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

package utils

import (
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/wso2/agent-manager/agent-manager-service/spec"
)

func TestPublicGitRepositoryPath(t *testing.T) {
	require.True(t, ValidRepositoryPath("org-1/team_2", "v1.agent"))
	for _, owner := range []string{"", "/", "/org", "org/", "org//team", ".", "team/..", "team/./sub", "org%2frepo", "org;id", "x@evil", "org?key", "org\n", strings.Repeat("x", 2048)} {
		require.False(t, ValidRepositoryPath(owner, "repo"), owner)
	}
	for _, repo := range []string{"", ".", "..", "../repo", "a/b", "branch#x", "abc:secret", "org.git?x", "org/repo", "x\\y"} {
		require.False(t, ValidRepositoryPath("org", repo), repo)
	}
	for _, host := range []string{"", "github.com", "evil.gitlab.com", "gitlab.com@foo", "127.0.0.1", "gitlab.com:443", "https://gitee.com"} {
		require.False(t, IsGitHost(host), host)
	}
}

func TestParseRepositoryURL(t *testing.T) {
	for _, url := range []string{"https://github.com/org/repo", "https://gitlab.com/team/ai/repo.git", "https://codeup.aliyun.com/team/agents/repo/", "https://gitee.com/team/repo.git/"} {
		_, _, repo, ok := ParseRepositoryURL(url)
		require.True(t, ok, url)
		require.Equal(t, "repo", repo)
	}
	for _, url := range []string{"https://github.com/team/group/repo", "https://github.com/user/", "https://user:pass@github.com/team/repo", "http://gitlab.com/owner/repo", "git@gitee.com:user/name.git", "https://codeup.aliyun.com:443/team/name", "https://github.com./org/repo", "https://gitlab.com/team/../foo", "https://gitlab.com/team/%2F/repo", "https://github.com/org/repo?secret=x", "https://gitee.com/org/repo#ref", "https://gitee.com/org//repo", "https://127.0.0.1/org/repo"} {
		_, _, _, ok := ParseRepositoryURL(url)
		require.False(t, ok, url)
	}
}

func TestGitMetadataCredentialsAndBranchValidation(t *testing.T) {
	secret := "github-key"
	query := &spec.ListBranchesRequest{Owner: "group/team", Repository: "agent", SecretRef: &secret}
	require.Error(t, ValidateListBranchesRequestForHost(query, "gitlab.com"))
	query.SecretRef = nil
	require.NoError(t, ValidateListBranchesRequestForHost(query, "gitlab.com"))
	require.Error(t, ValidateListBranchesRequestForHost(query, "github.com"))
	ref := "refs/heads/" + strings.Repeat("a", MaxGitBranchLength)
	req := &spec.ListCommitsRequest{Owner: "group", Repo: "agent", Branch: &ref}
	require.NoError(t, ValidateListCommitsRequest(req))
	for _, invalid := range []string{ref + "a", "refs/heads/", "refs/heads/-main", "refs/heads/../main"} {
		req.Branch = &invalid
		require.Error(t, ValidateListCommitsRequest(req))
	}
}
