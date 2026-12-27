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
	"bytes"
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"regexp"
	"strings"
	"time"

	"github.com/wso2/agent-manager/agent-manager-service/utils"
)

var (
	commitHash  = regexp.MustCompile("^[a-f0-9]{40}$")
	remoteSlots = make(chan struct{}, 4)
)

type remoteProvider struct {
	host string
}

func (r *remoteProvider) GetProviderType() ProviderType {
	return ProviderType(r.host)
}

type remoteRefs struct {
	branches []Branch
	head     string
}

// Keep output bounded even if a remote advertises an excessive number of refs.
type refBuffer struct {
	buf bytes.Buffer
}

func (b *refBuffer) Write(p []byte) (int, error) {
	if b.buf.Len()+len(p) > 2<<20 {
		return 0, errors.New("remote Git reference list too large")
	}
	return b.buf.Write(p)
}

func (r *remoteProvider) refs(ctx context.Context, owner, repo string) (remoteRefs, error) {
	if !utils.IsGitHost(r.host) || !utils.ValidRepositoryPath(owner, repo) {
		return remoteRefs{}, errors.New("invalid public Git repository")
	}
	select {
	case remoteSlots <- struct{}{}:
		defer func() { <-remoteSlots }()
	default:
		return remoteRefs{}, ErrRateLimited
	}

	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	url := "https://" + r.host + "/" + owner + "/" + repo + ".git"
	// No user-supplied flags or refspecs. No fetch, working tree, local config,
	// credential helpers, implicit proxies, external transports, or redirects.
	cmd := exec.CommandContext(ctx, "git",
		"-c", "http.followRedirects=false", "-c", "credential.helper=",
		"ls-remote", "--symref", "--", url, "HEAD", "refs/heads/*")
	cmd.Dir = "/"
	cmd.Env = []string{
		"PATH=/usr/bin:/bin", "HOME=" + os.DevNull, "LC_ALL=C",
		"GIT_CONFIG_NOSYSTEM=1", "GIT_CONFIG_GLOBAL=" + os.DevNull,
		"GIT_ALLOW_PROTOCOL=https", "GIT_TERMINAL_PROMPT=0",
		"GIT_HTTP_LOW_SPEED_LIMIT=1", "GIT_HTTP_LOW_SPEED_TIME=10",
	}
	cmd.WaitDelay = time.Second
	containGitProcess(cmd)
	var output refBuffer
	cmd.Stdout = &output
	if err := cmd.Run(); err != nil {
		if ctx.Err() != nil {
			return remoteRefs{}, ctx.Err()
		}
		return remoteRefs{}, fmt.Errorf("read public Git references: %w", err)
	}
	return parseRefs(output.buf.String())
}

func parseRefs(output string) (remoteRefs, error) {
	const prefix = "refs/heads/"
	var result remoteRefs
	var defaultBranch string
	for line := range strings.SplitSeq(output, "\n") {
		value, ref, ok := strings.Cut(line, "\t")
		if !ok || (ref != "HEAD" && !strings.HasPrefix(ref, prefix)) {
			continue
		}
		if ref == "HEAD" && strings.HasPrefix(value, "ref: "+prefix) {
			defaultBranch = strings.TrimPrefix(value, "ref: "+prefix)
			continue
		}
		if !commitHash.MatchString(value) {
			return remoteRefs{}, errors.New("unsupported Git object ID")
		}
		if ref == "HEAD" {
			result.head = value
		} else {
			result.branches = append(result.branches, Branch{
				Name: strings.TrimPrefix(ref, prefix), CommitSHA: value,
			})
		}
	}
	// Bring the default into the first page even for repositories with many branches.
	for i, b := range result.branches {
		if b.Name == defaultBranch {
			b.IsDefault = true
			copy(result.branches[1:], result.branches[:i])
			result.branches[0] = b
			break
		}
	}
	return result, nil
}

func (r *remoteProvider) ListBranches(ctx context.Context, owner, repo string, opts ListBranchesOptions) (*ListBranchesResponse, error) {
	refs, err := r.refs(ctx, owner, repo)
	if err != nil {
		return nil, err
	}
	perPage, page := normalizePagination(opts.PerPage, opts.Page)
	total := len(refs.branches)
	start := total
	if page-1 <= total/perPage {
		start = min(total, (page-1)*perPage)
	}
	end := min(total, start+perPage)
	branches := refs.branches[start:end]
	if !opts.IncludeDefault {
		for i := range branches {
			branches[i].IsDefault = false
		}
	}
	return &ListBranchesResponse{
		Branches: branches, TotalCount: total, Page: page, PerPage: perPage, HasMore: end < total,
	}, nil
}

// ListCommits reports the exact advertised tip only. A reference advertisement
// contains no author, message, or date. Never infer or invent these fields.
func (r *remoteProvider) ListCommits(ctx context.Context, owner, repo string, opts ListCommitsOptions) (*ListCommitsResponse, error) {
	if opts.Author != "" || opts.Path != "" || opts.Since != nil || opts.Until != nil {
		return nil, errors.New("commit history filters are unavailable for public Git references")
	}
	refs, err := r.refs(ctx, owner, repo)
	if err != nil {
		return nil, err
	}
	var sha string
	if opts.SHA == "" {
		sha = refs.head
	} else {
		name, exactBranch := strings.CutPrefix(opts.SHA, "refs/heads/")
		for _, branch := range refs.branches {
			if branch.Name == name || (!exactBranch && branch.CommitSHA == opts.SHA) {
				sha = branch.CommitSHA
				break
			}
		}
	}
	if sha == "" {
		return nil, ErrNotFound
	}
	perPage, page := normalizePagination(opts.PerPage, opts.Page)
	result := &ListCommitsResponse{TotalCount: 1, Page: page, PerPage: perPage}
	if page == 1 {
		result.Commits = []Commit{{SHA: sha, IsLatest: true}}
	}
	return result, nil
}
