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

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useListBranches, useListCommits } from "@agent-management-platform/api-client";
import {
  globalConfig,
  isValidGitBranch,
  parseGitRepository,
  t,
  type GitRepository,
} from "@agent-management-platform/types";
import { Alert, Autocomplete, Box, Button, Form, TextField } from "@wso2/oxygen-ui";

interface GitRepositoryFieldsProps {
  orgName: string;
  repositoryUrl: string;
  branch: string;
  appPath: string;
  gitSecretRef?: string;
  errors: Record<string, string | undefined>;
  onChange: (key: "repositoryUrl" | "branch" | "appPath" | "gitSecretRef", value: string) => void;
  onVerified: (verified: boolean) => void;
  credentials?: ReactNode;
  disabled?: boolean;
  editing?: boolean;
}

export function GitRepositoryFields(props: GitRepositoryFieldsProps) {
  const { repositoryUrl, onChange, errors, disabled, orgName } = props;
  const repository = parseGitRepository(repositoryUrl);
  const canAuthenticate = !globalConfig?.gitLinkOnly && repository?.host === "github.com";
  const secretRef = canAuthenticate ? props.gitSecretRef || undefined : undefined;
  return (
    <Form.Stack spacing={2}>
      <Form.ElementWrapper label={t("Git repository URL")} name="repositoryUrl">
        <TextField
          id="repositoryUrl"
          value={repositoryUrl}
          placeholder="https://github.com/owner/repo"
          disabled={disabled}
          fullWidth
          onChange={(e) => {
            onChange("repositoryUrl", e.target.value);
            if (repository && props.branch !== "main") onChange("branch", "main");
            if (props.gitSecretRef) onChange("gitSecretRef", "");
          }}
          error={!!errors.repositoryUrl}
          helperText={
            errors.repositoryUrl ||
            t("Use an HTTPS clone URL from GitHub, GitLab.com, Gitee or Codeup.")
          }
        />
      </Form.ElementWrapper>
      {canAuthenticate && props.credentials}
      <BranchSelector
        key={JSON.stringify([orgName, repository, secretRef])}
        {...props}
        repository={repository}
        gitSecretRef={secretRef}
      />
    </Form.Stack>
  );
}

// A new URL or credential mounts a fresh selector. An old request may finish,
// but cannot select a branch for a different repository.
function BranchSelector(props: GitRepositoryFieldsProps & { repository: GitRepository | null }) {
  const {
    orgName,
    repository,
    branch,
    appPath,
    gitSecretRef,
    errors,
    disabled,
    onChange,
    onVerified,
    editing,
  } = props;
  const [requested, setRequested] = useState(false);
  const [checkedBranch, setCheckedBranch] = useState("");
  const preferDefault = useRef(!editing);
  const auth = gitSecretRef ? { secretRef: gitSecretRef } : {};
  const branches = useListBranches(
    orgName,
    {
      owner: repository?.owner ?? "",
      repository: repository?.repo ?? "",
      includeDefault: true,
      ...auth,
    },
    { host: repository?.host, limit: 100 },
    requested && !!repository,
  );
  const ready = requested && branches.isSuccess && !branches.isFetching;
  const list = ready ? (branches.data.branches ?? []) : [];
  const selected = list.find((item) => item.name === branch);
  const manual = !!list.length && !selected && isValidGitBranch(branch);
  const checked = manual && checkedBranch === branch;
  const latest = useListCommits(
    orgName,
    {
      owner: repository?.owner ?? "",
      repo: repository?.repo ?? "",
      branch: `refs/heads/${branch}`,
      ...auth,
    },
    { host: repository?.host, limit: 1 },
    checked,
  );
  const sha =
    selected?.commitSha ||
    (checked && latest.isSuccess && !latest.isFetching ? latest.data.commits?.[0]?.sha : undefined);
  const verified = !!sha && isValidGitBranch(branch);
  const loading = branches.isFetching || (checked && latest.isFetching);

  useEffect(() => {
    if (list.length && preferDefault.current) {
      preferDefault.current = false;
      const preferred = list.find((item) => item.isDefault)?.name ?? "";
      if (preferred !== branch) onChange("branch", preferred);
    }
  }, [list, branch, onChange]);

  useEffect(() => {
    onVerified(verified);
  }, [onVerified, verified]);

  const connect = () => {
    if (manual) {
      if (checked) void latest.refetch();
      else setCheckedBranch(branch);
    } else {
      setCheckedBranch("");
      if (requested) void branches.refetch();
      else setRequested(true);
    }
  };

  return (
    <>
      <Box display="flex" alignItems="center" gap={1.5} flexWrap="wrap">
        <Button
          type="button"
          variant="outlined"
          disabled={disabled || !repository || !orgName || loading}
          onClick={connect}
        >
          {loading
            ? t("Connecting...")
            : manual
              ? t("Check branch")
              : ready && list.length
                ? t("Refresh branches")
                : t("Connect repository")}
        </Button>
        {verified && (
          <Alert severity="success" role="status" sx={{ py: 0, overflowWrap: "anywhere" }}>
            {t("Connected · {branch} · {sha}", { branch, sha: sha.slice(0, 8) })}
          </Alert>
        )}
      </Box>
      {requested && branches.isError && (
        <Alert severity="error">
          {t("Cannot connect. Check the repository URL and read access, then retry.")}
        </Alert>
      )}
      {ready && list.length === 0 && (
        <Alert severity="warning">{t("No branches found. Push a commit and reconnect.")}</Alert>
      )}
      {list.length > 0 && !list.some((item) => item.isDefault) && !verified && (
        <Alert severity="info">
          {t("Default branch not listed. Choose a branch or type its full name.")}
        </Alert>
      )}
      {checked && !loading && !verified && (
        <Alert severity="error">{t("Cannot read this branch. Check the name and retry.")}</Alert>
      )}
      <Form.Stack direction="row" spacing={2}>
        <Form.ElementWrapper label={t("Branch")} name="branch">
          <Autocomplete
            id="branch"
            freeSolo
            fullWidth
            disabled={disabled}
            loading={branches.isFetching}
            options={list.map((item) => item.name)}
            value={branch || null}
            inputValue={branch}
            onInputChange={(_, value, reason) => {
              if (reason === "reset" || reason === "blur") return;
              preferDefault.current = false;
              setCheckedBranch("");
              onChange("branch", value);
            }}
            renderInput={(params) => (
              <TextField
                {...params}
                placeholder="main"
                error={!!errors.branch}
                helperText={errors.branch || t("Select a branch or type its full name.")}
              />
            )}
          />
        </Form.ElementWrapper>
        <Form.ElementWrapper label={t("Project Path")} name="appPath">
          <TextField
            id="appPath"
            placeholder="/"
            value={appPath}
            onChange={(e) => onChange("appPath", e.target.value)}
            disabled={disabled}
            error={!!errors.appPath}
            helperText={
              errors.appPath || t("Use / for the root or a path such as /agents/support.")
            }
            fullWidth
          />
        </Form.ElementWrapper>
      </Form.Stack>
    </>
  );
}
