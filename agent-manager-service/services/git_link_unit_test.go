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

package services

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/wso2/agent-manager/agent-manager-service/clients/gitprovider"
	"github.com/wso2/agent-manager/agent-manager-service/spec"
)

type linkMetadataStub struct {
	RepositoryService
	request  spec.ListCommitsRequest
	org      string
	provider gitprovider.ProviderType
	result   *spec.ListCommitsResponse
	err      error
}

func (m *linkMetadataStub) ListCommits(_ context.Context, r spec.ListCommitsRequest, org string, kind gitprovider.ProviderType, limit, offset int) (*spec.ListCommitsResponse, error) {
	m.request, m.org, m.provider = r, org, kind
	return m.result, m.err
}

func TestVerifyGitLink(t *testing.T) {
	ctx := context.Background()
	stub := &linkMetadataStub{result: &spec.ListCommitsResponse{Commits: []spec.Commit{{Sha: "a1234567"}}}}
	service := &agentManagerService{gitRepositoryService: stub}
	repo := &spec.RepositoryConfig{Url: "https://github.com/org/bot.git", Branch: "feature/agent", AppPath: "/agents/bot"}
	repo.SetSecretRef("org-key")
	require.NoError(t, service.verifyRepositoryBranch(ctx, "org-1", repo))
	require.Equal(t, "org-1", stub.org)
	require.Equal(t, gitprovider.ProviderGitHub, stub.provider)
	require.Equal(t, "org-key", stub.request.GetSecretRef())
	require.Equal(t, "refs/heads/feature/agent", stub.request.GetBranch())
	require.Equal(t, "bot", stub.request.Repo)
	repo = &spec.RepositoryConfig{Url: "https://gitlab.com/org/team/agent/", Branch: "main", AppPath: "/"}
	require.NoError(t, service.verifyRepositoryBranch(ctx, "org-1", repo))
	require.Nil(t, stub.request.SecretRef)
	require.Equal(t, "org/team", stub.request.Owner)
	require.Equal(t, "refs/heads/main", stub.request.GetBranch())
	require.Equal(t, gitprovider.ProviderType("gitlab.com"), stub.provider)
	for _, bad := range []*spec.ListCommitsResponse{nil, {}, {Commits: []spec.Commit{{}}}} {
		stub.result = bad
		require.Error(t, service.verifyRepositoryBranch(ctx, "org-1", repo))
	}
	stub.err = gitprovider.ErrNotFound
	require.Error(t, service.verifyRepositoryBranch(ctx, "org-1", repo))
	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	require.ErrorIs(t, service.verifyRepositoryBranch(cancelled, "org-1", repo), context.Canceled)
}

func TestLinkOnlyGitHostRestrictions(t *testing.T) {
	ctx := context.Background()
	// Any attempted credential lookup would panic on the unconfigured stub.
	svc := newRepoService(&gitCredsStub{})
	for _, host := range []string{"gitlab.com", "gitee.com", "codeup.aliyun.com"} {
		_, err := svc.ListBranches(ctx, branchReq("org-key"), "org-1", RepositoryProvider(host), 1, 0)
		require.Error(t, err)
		req := &spec.CreateAgentRequest{Provisioning: spec.Provisioning{Type: "internal", Repository: &spec.RepositoryConfig{Url: "https://" + host + "/org/agent"}}}
		require.Error(t, (&agentManagerService{}).CreateAgent(ctx, "org-1", "demo", req))
	}
	require.Error(t, (&agentManagerService{}).CreateLinkedAgent(ctx, "org-1", "demo", &spec.CreateAgentRequest{Provisioning: spec.Provisioning{Type: "external"}}))
}

func TestRepositoryPage(t *testing.T) {
	for _, tc := range [][5]int{{0, 0, 1, 30, 0}, {100, 100, 2, 100, 0}, {5, 13, 3, 5, 3}, {1000, 0, 1, 100, 0}} {
		page, size, skip := repositoryPage(tc[0], tc[1])
		require.Equal(t, [3]int{tc[2], tc[3], tc[4]}, [3]int{page, size, skip})
	}
}
