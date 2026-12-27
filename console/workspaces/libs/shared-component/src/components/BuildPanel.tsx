/**
 * Copyright (c) 2025, WSO2 LLC. (https://www.wso2.com).
 *
 * WSO2 LLC. licenses this file to you under the Apache License,
 * Version 2.0 (the "License"); you may not use this file except
 * in compliance with the License.
 * You may obtain a copy of the License at
 *
 * http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import {
  globalConfig,
  parseGitRepository,
  t,
  type RepositoryConfig,
} from "@agent-management-platform/types";
import { useBuildAgent, useGetAgent, useListCommits } from "@agent-management-platform/api-client";
import { Wrench } from "@wso2/oxygen-ui-icons-react";
import {
  Alert,
  Box,
  Button,
  Typography,
  Link,
  Select,
  MenuItem,
  SelectChangeEvent,
  CircularProgress,
  FormControl,
  FormHelperText,
  Chip,
} from "@wso2/oxygen-ui";
import { DrawerHeader, DrawerContent } from "@agent-management-platform/views";
import { useEffect, useState } from "react";

interface BuildPanelProps {
  onClose: () => void;
  orgName: string;
  projName: string;
  agentName: string;
}

export function isLinkOnlyRepository(url: string | undefined, agentName?: string) {
  const host = url && parseGitRepository(url)?.host;
  return (
    (!!host && host !== "github.com") ||
    (!!globalConfig.gitLinkOnly && (!agentName || agentName !== globalConfig.gitBuildAgent))
  );
}

function useRepositoryCommits(orgName: string, repository?: RepositoryConfig) {
  const repo = repository && parseGitRepository(repository.url);
  const secretRef =
    !globalConfig.gitLinkOnly && repo?.host === "github.com" && repository?.secretRef;
  return useListCommits(
    orgName,
    {
      owner: repo?.owner || "",
      repo: repo?.repo || "",
      branch: repository?.branch ? `refs/heads/${repository.branch}` : undefined,
      ...(secretRef ? { secretRef } : {}),
    },
    { host: repo?.host, limit: 50 },
    !!repo && !!repository?.branch,
  );
}

export function RepositorySummary({
  orgName,
  repository,
}: {
  orgName: string;
  repository: RepositoryConfig;
}) {
  const repo = parseGitRepository(repository.url);
  const { data, isFetching, isError, refetch } = useRepositoryCommits(orgName, repository);
  if (!repo)
    return (
      <Alert severity="warning">
        {t("Enter an HTTPS clone URL without credentials, query parameters or fragments.")}
      </Alert>
    );
  const remote = `https://${repo.host}/${repo.owner}/${repo.repo}`;
  return (
    <Box display="flex" flexDirection="column" gap={2} sx={{ overflowWrap: "anywhere" }}>
      <Alert severity="info">
        {t("Repository linked. Builds and deployments are disabled here.")}
      </Alert>
      <Box display="flex" flexWrap="wrap" gap={2} alignItems="center">
        <Link href={remote} target="_blank" rel="noopener noreferrer">
          {remote}
        </Link>
        <Chip label={`${t("Branch")} · ${repository.branch}`} variant="outlined" />
        <Chip label={`${t("Project Path")} · ${repository.appPath}`} variant="outlined" />
      </Box>
      <Box display="flex" alignItems="center" gap={2}>
        <Typography variant="h5">{t("Recent commits")}</Typography>
        <Button
          variant="outlined"
          size="small"
          disabled={isFetching}
          onClick={() => void refetch()}
        >
          {isFetching ? t("Loading...") : t("Refresh")}
        </Button>
      </Box>
      {repo.host !== "github.com" && (
        <Typography variant="body2" color="text.secondary">
          {t("Only the latest commit on this branch is available.")}
        </Typography>
      )}
      {isError || (!isFetching && !data?.commits?.length) ? (
        <Alert severity="warning">{t("Cannot read this branch. Check the name and retry.")}</Alert>
      ) : (
        data?.commits?.slice(0, 10).map((commit, index) => (
          <Box key={commit.sha} display="flex" gap={1.5} alignItems="center">
            <Typography
              component="code"
              variant="body2"
              title={commit.sha}
              sx={{ fontFamily: "monospace" }}
            >
              {commit.sha.slice(0, 8)}
            </Typography>
            {index === 0 && (
              <Chip label={t("Latest")} size="small" color="primary" variant="outlined" />
            )}
            {commit.message && (
              <Typography variant="body2">{commit.message.split("\n")[0]}</Typography>
            )}
          </Box>
        ))
      )}
    </Box>
  );
}

export function BuildPanel({ onClose, orgName, projName, agentName }: BuildPanelProps) {
  const [commitId, setCommitId] = useState<string>("");

  const { mutate: buildAgent, isPending } = useBuildAgent();
  const { data: agent, isLoading: isLoadingAgent } = useGetAgent({
    orgName,
    projName,
    agentName,
  });

  const repository = agent?.provisioning?.repository;
  const selectedBranch = repository?.branch;
  const linkOnly = isLinkOnlyRepository(repository?.url, agentName);
  const {
    data: commitsData,
    isLoading: isLoadingCommits,
    isError: isCommitsError,
  } = useRepositoryCommits(orgName, linkOnly ? undefined : repository);

  useEffect(() => {
    setCommitId("");
  }, [repository?.url, repository?.secretRef, selectedBranch]);

  const commits = commitsData?.commits || [];

  // An empty commitId means "use latest"; resolve it to the first commit's
  // sha here so the build request never sends "" (which produces builds
  // with no commit hash).
  const handleCommitChange = (event: SelectChangeEvent<string>) => {
    setCommitId(event.target.value);
  };

  const handleBuild = async () => {
    if (linkOnly) return;
    try {
      const resolvedCommitId = !isCommitsError && !commitId ? commits[0]?.sha || "" : commitId;

      buildAgent(
        {
          params: {
            orgName,
            projName,
            agentName,
          },
          query: {
            commitId: isCommitsError ? "" : resolvedCommitId,
          },
        },
        {
          onSuccess: () => {
            onClose();
          },
        },
      );
    } catch {
      // Build trigger failed - error handling can be added here if needed
    }
  };

  if (linkOnly && repository) {
    return (
      <Box display="flex" flexDirection="column" height="100%">
        <DrawerHeader icon={<Wrench size={24} />} title={t("Recent commits")} onClose={onClose} />
        <DrawerContent>
          <RepositorySummary orgName={orgName} repository={repository} />
        </DrawerContent>
      </Box>
    );
  }

  return (
    <Box display="flex" flexDirection="column" height="100%">
      <DrawerHeader icon={<Wrench size={24} />} title={t("Trigger Build")} onClose={onClose} />
      <DrawerContent>
        <Typography variant="body2" color="text.secondary">
          {t("Build {agent} from the latest commit, or choose a specific one below.", {
            agent: agent?.displayName || agentName,
          })}
        </Typography>

        <Box display="flex" flexDirection="column" gap={2}>
          {isCommitsError ? (
            <Alert severity="warning">
              {t("Failed to load commits. The build will use the latest commit from the branch.")}
            </Alert>
          ) : (
            <Box>
              <Typography variant="body2" sx={{ mb: 0.5, fontWeight: 500 }}>
                {t("Commit")}
              </Typography>
              <FormControl fullWidth size="small">
                <Select
                  displayEmpty
                  id="commit-select"
                  value={commitId || ""}
                  onChange={handleCommitChange}
                  disabled={isLoadingCommits || !selectedBranch}
                  renderValue={(selected) => {
                    if (!selected) {
                      return (
                        <Typography variant="body2" color="text.secondary">
                          {t("Latest commit")}
                        </Typography>
                      );
                    }
                    const commit = commits.find((c) => c.sha === selected);
                    if (commit) {
                      return (
                        <Box display="flex" alignItems="center" gap={1}>
                          <Typography variant="body2" noWrap>
                            {commit.message?.split("\n")[0] || commit.shortSha}
                          </Typography>
                        </Box>
                      );
                    }
                    return selected;
                  }}
                  endAdornment={
                    isLoadingCommits ? <CircularProgress size={20} sx={{ mr: 2 }} /> : undefined
                  }
                  MenuProps={{
                    PaperProps: {
                      style: {
                        maxHeight: 300,
                      },
                    },
                  }}
                >
                  {commits.map((commit, index) => (
                    <MenuItem key={commit.sha} value={commit.sha}>
                      <Box display="flex" flexDirection="column" width="100%">
                        <Box display="flex" alignItems="center" gap={1}>
                          <Typography variant="body2" noWrap sx={{ maxWidth: 350 }}>
                            {commit.message?.split("\n")[0] || ""}
                          </Typography>
                          {index === 0 && (
                            <Chip
                              label={t("Latest")}
                              size="small"
                              color="primary"
                              variant="outlined"
                            />
                          )}
                        </Box>
                        <Typography variant="caption" color="text.secondary">
                          {commit.shortSha}
                        </Typography>
                      </Box>
                    </MenuItem>
                  ))}
                </Select>
                <FormHelperText>
                  {t("Select a commit to build, or leave unselected to use the latest")}
                </FormHelperText>
              </FormControl>
            </Box>
          )}
        </Box>

        <Box display="flex" gap={1} justifyContent="flex-end" width="100%">
          <Button variant="outlined" color="primary" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button
            variant="contained"
            color="primary"
            onClick={handleBuild}
            startIcon={<Wrench size={16} />}
            disabled={linkOnly || isPending || isLoadingAgent || !selectedBranch}
          >
            {t("Trigger Build")}
          </Button>
        </Box>
      </DrawerContent>
    </Box>
  );
}
