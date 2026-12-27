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

package controllers

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/wso2/agent-manager/agent-manager-service/middleware"
	"github.com/wso2/agent-manager/agent-manager-service/services"
	"github.com/wso2/agent-manager/agent-manager-service/spec"
	"github.com/wso2/agent-manager/agent-manager-service/utils"
)

// Capture both paths so a rejected request cannot accidentally start a build.
type gitLinkServiceSpy struct {
	services.AgentManagerService
	calls         []string
	ouID, project string
	payload       *spec.CreateAgentRequest
}

func (s *gitLinkServiceSpy) CreateAgent(_ context.Context, ouID, project string, req *spec.CreateAgentRequest) error {
	s.calls = append(s.calls, "create")
	s.ouID, s.project, s.payload = ouID, project, req
	return nil
}

func (s *gitLinkServiceSpy) CreateLinkedAgent(_ context.Context, ouID, project string, req *spec.CreateAgentRequest) error {
	s.calls = append(s.calls, "link")
	s.ouID, s.project, s.payload = ouID, project, req
	return nil
}

func TestCreateAgentGitLinkMode(t *testing.T) {
	const (
		github = "https://github.com/example/agent.git"
		gitlab = "https://gitlab.com/example/team/agent.git"
		path   = "/orgs/acme/projects/platform/agents"
		body   = `{
			"name":"agent-one","displayName":"Agent One",
			"provisioning":{"type":"internal","repository":{"url":%q,"branch":"feature/chat","appPath":"/agent","secretRef":null}},
			"agentType":{"type":"agent-api","subType":"chat-api"},
			"inputInterface":{"type":"HTTP","port":8000,"basePath":"/"},
			"build":{"type":"docker","docker":{"dockerfilePath":"/Dockerfile"}}
		}`
	)
	for _, tc := range []struct {
		name, repo, query, wantCall string
	}{
		{"github link only", github, "?linkOnly=true", "link"},
		{"github explicit build", github, "?linkOnly=false", "create"},
		{"github default build", github, "", "create"},
		{"gitlab link only", gitlab, "?linkOnly=true", "link"},
		{"gitlab default build rejected", gitlab, "", ""},
		{"gitlab explicit build rejected", gitlab, "?linkOnly=false", ""},
		{"duplicate flags", github, "?linkOnly=true&linkOnly=true", ""},
		{"conflicting flags", github, "?linkOnly=false&linkOnly=true", ""},
		{"empty flag", github, "?linkOnly=", ""},
		{"unknown flag value", github, "?linkOnly=maybe", ""},
		{"malformed query escape", github, "?linkOnly=%zz", ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			svc := &gitLinkServiceSpy{}
			ctrl := NewAgentController(svc, nil)
			req := httptest.NewRequest(http.MethodPost, path+tc.query, strings.NewReader(fmt.Sprintf(body, tc.repo)))
			req.SetPathValue(utils.PathParamProjName, "platform")
			req = req.WithContext(middleware.WithResolvedOrg(req.Context(), middleware.ResolvedOrg{OUID: "ou-acme"}))
			w := httptest.NewRecorder()
			ctrl.CreateAgent(w, req)
			if tc.wantCall == "" {
				assert.Equal(t, http.StatusBadRequest, w.Code, w.Body.String())
				assert.Empty(t, svc.calls)
				return
			}
			require.Equal(t, http.StatusAccepted, w.Code, w.Body.String())
			assert.Equal(t, []string{tc.wantCall}, svc.calls)
			assert.Equal(t, "ou-acme", svc.ouID)
			assert.Equal(t, "platform", svc.project)
			require.NotNil(t, svc.payload)
			require.NotNil(t, svc.payload.Provisioning.Repository)
			assert.Equal(t, tc.repo, svc.payload.Provisioning.Repository.Url)
			assert.Equal(t, "feature/chat", svc.payload.Provisioning.Repository.Branch)
			assert.Equal(t, "/agent", svc.payload.Provisioning.Repository.AppPath)
		})
	}
}
