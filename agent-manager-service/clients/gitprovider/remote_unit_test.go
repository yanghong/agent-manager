// Copyright (c) 2026, WSO2 LLC. (https://www.wso2.com).
//
// WSO2 LLC. licenses this file to you under the Apache License,
// Version 2.0 (the "License"); you may not use this file except
// in compliance with the License.
// You may obtain a copy of the License at
//
// http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing,
// software distributed under the License is distributed on an
// "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
// KIND, either express or implied.  See the License for the
// specific language governing permissions and limitations
// under the License.

package gitprovider

import (
	"context"
	"math"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestPublicGitProvider(t *testing.T) {
	for _, host := range []string{"gitlab.com", "gitee.com", "codeup.aliyun.com"} {
		p, err := NewProviderFromURL("https://"+host+"/team/group/repo.git", Config{})
		require.NoError(t, err)
		require.Equal(t, ProviderType(host), p.GetProviderType())
		_, err = NewProvider(ProviderType(host), Config{Token: "github-only"})
		require.ErrorIs(t, err, ErrForbidden)
	}
	for _, repoURL := range []string{
		"git@gitlab.com:group/repo.git", "https://github.com.other.net/team/repo",
		"https://token@github.com/team/repo", "https://github.com/team/repo?query",
		"https://gitlab.com.other.net/team/repo", "https://user:pass@gitee.com/team/repo",
		"http://codeup.aliyun.com/team/repo", "https://gitlab.com:443/team/repo",
		"https://gitlab.com/group/repo?key=value", "https://gitee.com/user/repo#branch",
		"https://gitlab.com/team/%2e%2e/repo", "https://gitlab.com/team/../repo",
	} {
		_, err := NewProviderFromURL(repoURL, Config{})
		require.Error(t, err, repoURL)
	}
	for _, repoURL := range []string{"git@github.com:owner/repo.git", "https://github.com/owner/repo"} {
		p, err := NewProviderFromURL(repoURL, Config{Token: "github-only"})
		require.NoError(t, err)
		require.Equal(t, ProviderGitHub, p.GetProviderType())
	}
}

const (
	mainSHA    = "abcd0123456789abcd0123456789abcd01234567"
	featureSHA = "bbbb0123456789abcd0123456789abcd01234567"
)

// The executable stub makes it impossible for this test to contact a remote.
// It also checks the exact command, working directory and credential isolation.
func stubGit(t *testing.T, script string) Provider {
	t.Helper()
	if runtime.GOOS == "windows" {
		t.Skip("requires POSIX shell")
	}
	dir := t.TempDir()
	require.NoError(t, os.WriteFile(filepath.Join(dir, "git"), []byte("#!/bin/sh\nset -eu\n"+script+"\n"), 0o700))
	t.Setenv("PATH", dir)
	t.Setenv("GIT_ASKPASS", "must not inherit")
	t.Setenv("GIT_CONFIG_COUNT", "1")
	t.Setenv("HTTPS_PROXY", "must not inherit")
	t.Setenv("GIT_TOKEN", "must not inherit")
	p, err := NewProvider("gitlab.com", Config{})
	require.NoError(t, err)
	return p
}

func TestRemoteReferenceWorkflow(t *testing.T) {
	p := stubGit(t, `
test "$PWD" = /
test "$GIT_CONFIG_NOSYSTEM" = 1
test "$GIT_CONFIG_GLOBAL" = /dev/null
test "$GIT_ALLOW_PROTOCOL" = https
test "$GIT_TERMINAL_PROMPT" = 0
test -z "${GIT_CONFIG_COUNT-}${GIT_ASKPASS-}${HTTPS_PROXY-}${GIT_TOKEN-}"
test "$*" = "-c http.followRedirects=false -c credential.helper= ls-remote --symref -- https://gitlab.com/team/group/repo.git HEAD refs/heads/*"
printf 'ref: refs/heads/main\tHEAD\n'
printf '`+mainSHA+`\tHEAD\n'
printf '`+featureSHA+`\trefs/heads/feature/test\n'
printf '`+mainSHA+`\trefs/heads/main\n'
printf '`+featureSHA+`\trefs/tags/other\n'
`)
	ctx := t.Context()
	branches, err := p.ListBranches(ctx, "team/group", "repo", ListBranchesOptions{PerPage: 1, IncludeDefault: true})
	require.NoError(t, err)
	require.True(t, branches.HasMore)
	require.Equal(t, 2, branches.TotalCount)
	require.Equal(t, []Branch{{Name: "main", IsDefault: true, CommitSHA: mainSHA}}, branches.Branches)
	branches, err = p.ListBranches(ctx, "team/group", "repo", ListBranchesOptions{Page: 2, PerPage: 1})
	require.NoError(t, err)
	require.False(t, branches.HasMore)
	require.Equal(t, []Branch{{Name: "feature/test", CommitSHA: featureSHA}}, branches.Branches)
	branches, err = p.ListBranches(ctx, "team/group", "repo", ListBranchesOptions{Page: math.MaxInt})
	require.NoError(t, err)
	require.Empty(t, branches.Branches)

	for branch, want := range map[string]string{"": mainSHA, "main": mainSHA, "feature/test": featureSHA, featureSHA: featureSHA, "refs/heads/feature/test": featureSHA} {
		commits, err := p.ListCommits(ctx, "team/group", "repo", ListCommitsOptions{SHA: branch})
		require.NoError(t, err)
		require.False(t, commits.HasMore)
		require.Equal(t, []Commit{{SHA: want, IsLatest: true}}, commits.Commits)
	}
	_, err = p.ListCommits(ctx, "team/group", "repo", ListCommitsOptions{SHA: "refs/heads/" + featureSHA})
	require.ErrorIs(t, err, ErrNotFound)
	_, err = p.ListCommits(ctx, "team/group", "repo", ListCommitsOptions{SHA: "other"})
	require.ErrorIs(t, err, ErrNotFound)
	_, err = p.ListCommits(ctx, "team/group", "repo", ListCommitsOptions{Path: "/agent"})
	require.Error(t, err)
}

func TestRemoteFailures(t *testing.T) {
	ctx := t.Context()
	p := stubGit(t, "echo 'private server diagnostic' >&2; exit 128")
	_, err := p.ListBranches(ctx, "team", "repo", ListBranchesOptions{})
	require.Error(t, err)
	require.NotErrorIs(t, err, ErrNotFound)
	require.NotContains(t, err.Error(), "private server diagnostic")

	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	_, err = p.ListBranches(cancelled, "team", "repo", ListBranchesOptions{})
	require.ErrorIs(t, err, context.Canceled)

	p = stubGit(t, "/bin/sleep 20")
	timeout, stop := context.WithTimeout(ctx, 100*time.Millisecond)
	defer stop()
	_, err = p.ListBranches(timeout, "team", "repo", ListBranchesOptions{})
	require.ErrorIs(t, err, context.DeadlineExceeded)
	_, err = parseRefs("invalid\trefs/heads/main\n")
	require.Error(t, err)
	var out refBuffer
	_, err = out.Write([]byte(strings.Repeat("x", (2<<20)+1)))
	require.Error(t, err)
}
