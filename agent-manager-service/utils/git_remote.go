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

import "strings"

// IsGitHost lists the public HTTPS hosts supported via Git's read-only reference
// advertisement. GitHub uses its own API and credentials.
func IsGitHost(host string) bool {
	switch host {
	case "gitlab.com", "codeup.aliyun.com", "gitee.com":
		return true
	}
	return false
}

// ValidRepositoryPath permits nested groups but never a URL, credentials, or
// traversal. Callers supply the repository name without the .git transport suffix.
func ValidRepositoryPath(owner, repo string) bool {
	if len(owner)+len(repo)+1 > MaxRepositoryURLLength || repo == "." || !isValidGitHubIdentifier(repo) {
		return false
	}
	return validRepositoryOwner(owner)
}

func validRepositoryOwner(owner string) bool {
	if len(owner) > MaxRepositoryURLLength {
		return false
	}
	for segment := range strings.SplitSeq(owner, "/") {
		if segment == "." || !isValidGitHubIdentifier(segment) {
			return false
		}
	}
	return true
}

func validNamespace(host, owner string) bool {
	if host == "github.com" {
		return owner != "." && isValidGitHubIdentifier(owner)
	}
	return IsGitHost(host) && validRepositoryOwner(owner)
}

// ParseRepositoryURL accepts canonical HTTPS clone URLs only. Do not normalize
// encoded separators, userinfo, dot segments, port overrides or query strings.
func ParseRepositoryURL(raw string) (host, owner, repo string, ok bool) {
	rest, https := strings.CutPrefix(raw, "https://")
	host, path, slash := strings.Cut(rest, "/")
	if !https || !slash || len(raw) > MaxRepositoryURLLength {
		return "", "", "", false
	}
	path = strings.TrimSuffix(path, "/")
	idx := strings.LastIndexByte(path, '/')
	if idx <= 0 {
		return "", "", "", false
	}
	owner, repo = path[:idx], strings.TrimSuffix(path[idx+1:], ".git")
	if !validNamespace(host, owner) || !ValidRepositoryPath(owner, repo) {
		return "", "", "", false
	}
	return host, owner, repo, true
}
