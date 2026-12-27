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
	"fmt"
	"strings"

	"github.com/wso2/agent-manager/agent-manager-service/utils"
)

// NewProvider creates the appropriate git provider based on the provider type
func NewProvider(providerType ProviderType, cfg Config) (Provider, error) {
	switch {
	case providerType == ProviderGitHub:
		return NewGitHubProvider(cfg)
	case utils.IsGitHost(string(providerType)):
		if cfg.Token != "" {
			return nil, fmt.Errorf("public Git hosts do not accept GitHub credentials: %w", ErrForbidden)
		}
		return &remoteProvider{host: string(providerType)}, nil
	default:
		return nil, fmt.Errorf("unsupported git provider: %s", providerType)
	}
}

// NewProviderFromURL creates the appropriate git provider based on the repository URL
func NewProviderFromURL(repoURL string, cfg Config) (Provider, error) {
	providerType, err := DetectProvider(repoURL)
	if err != nil {
		return nil, err
	}
	return NewProvider(providerType, cfg)
}

// DetectProvider determines the provider type from a repository URL
func DetectProvider(repoURL string) (ProviderType, error) {
	// Retain GitHub's legacy SSH detection without accepting arbitrary hosts.
	if path, ok := strings.CutPrefix(repoURL, "git@github.com:"); ok {
		repoURL = "https://github.com/" + path
	}
	host, _, _, ok := utils.ParseRepositoryURL(repoURL)
	if !ok {
		return "", fmt.Errorf("invalid or unsupported Git repository URL")
	}
	if host == "github.com" {
		return ProviderGitHub, nil
	}
	return ProviderType(host), nil
}
