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

import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTheme, ThemeProvider } from "@wso2/oxygen-ui";
import { parseGitRepository, isValidGitBranch, t } from "@agent-management-platform/types";
import { GitRepositoryFields } from "./GitRepositoryFields";
import { RepositorySummary, isLinkOnlyRepository } from "./BuildPanel";

const { branches, commits, config } = vi.hoisted(() => ({
  branches: vi.fn(),
  commits: vi.fn(),
  config: { gitLinkOnly: false, gitBuildAgent: "demo" },
}));
vi.mock("@agent-management-platform/types", async (original) => ({
  ...(await original<typeof import("@agent-management-platform/types")>()),
  globalConfig: config,
}));
vi.mock("@agent-management-platform/views", () => ({}));
vi.mock("@agent-management-platform/api-client", () => ({
  useListBranches: branches,
  useListCommits: commits,
}));

const onVerified = vi.fn();
const refetch = vi.fn();
const theme = createTheme();

function Form({ editing = false }: { editing?: boolean }) {
  const [values, setValues] = useState({
    repositoryUrl: "https://github.com/team/repo",
    branch: "main",
    gitSecretRef: "private",
    appPath: "/",
  });
  return (
    <ThemeProvider theme={theme}>
      <GitRepositoryFields
        orgName="default"
        {...values}
        errors={{}}
        onChange={(key, value) => setValues((prev) => ({ ...prev, [key]: value }))}
        onVerified={onVerified}
        credentials={<span>Private credentials</span>}
        editing={editing}
      />
    </ThemeProvider>
  );
}

describe("Git repository address", () => {
  it.each(["gitlab.com", "codeup.aliyun.com", "gitee.com"])("keeps groups on %s", (host) => {
    expect(parseGitRepository(`https://${host}/team/sub-group/repo.git/`)).toEqual({
      host,
      owner: "team/sub-group",
      repo: "repo",
    });
  });
  it.each([
    "http://github.com/a/b",
    "https://user:pass@github.com/a/b",
    "https://user@github.com/a/b",
    "https://github.com/a/b?token=bad",
    "https://github.com/a/b#main",
    "https://github.com/a/b/tree/main",
    "https://github.com:443/a/b",
    "https://github.com.example.org/a/b",
    "https://gitlab.com/a/../b",
    "https://gitee.com/a/./b",
    "https://codeup.aliyun.com/a/%2e/b",
    "https://gitee.com/a//b",
    "https://gitlab.com/a/.git",
  ])("rejects %s", (url) => {
    expect(parseGitRepository(url)).toBeNull();
  });
  it.each(["", "-option", "main..branch", "/feature", "feature//one", "feature/one.lock"])(
    "rejects invalid branch %s",
    (branch) => {
      expect(isValidGitBranch(branch)).toBe(false);
    },
  );
});

describe("GitRepositoryFields", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    branches.mockReturnValue({
      isSuccess: true,
      data: {
        branches: [
          { name: "main", isDefault: false, commitSha: "222222222222" },
          { name: "release/latest", isDefault: true, commitSha: "1234abcdef01" },
        ],
      },
      refetch,
    });
    commits.mockReturnValue({
      isSuccess: true,
      data: { commits: [{ sha: "abcdef012345" }] },
      refetch,
    });
  });
  const connect = () =>
    fireEvent.click(screen.getByRole("button", { name: t("Connect repository") }));

  it("connects explicitly, uses the default, and accepts a different branch selection", () => {
    render(<Form />);
    expect(onVerified).toHaveBeenLastCalledWith(false);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    connect();
    expect(branches).toHaveBeenLastCalledWith(
      "default",
      {
        owner: "team",
        repository: "repo",
        includeDefault: true,
        secretRef: "private",
      },
      { host: "github.com", limit: 100 },
      true,
    );
    expect(screen.getByRole("status")).toHaveTextContent("1234abcd");
    expect(screen.getByRole("combobox")).toHaveValue("release/latest");
    fireEvent.mouseDown(screen.getByRole("combobox"));
    fireEvent.click(screen.getByRole("option", { name: "main" }));
    expect(screen.getByRole("status")).toHaveTextContent("22222222");
    expect(onVerified).toHaveBeenLastCalledWith(true);
  });

  it("preserves the configured branch and verifies an unlisted branch before saving", () => {
    render(<Form editing />);
    connect();
    expect(screen.getByRole("combobox")).toHaveValue("main");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "feature/git" } });
    expect(onVerified).toHaveBeenLastCalledWith(false);
    fireEvent.click(screen.getByRole("button", { name: t("Check branch") }));
    expect(commits).toHaveBeenLastCalledWith(
      "default",
      {
        owner: "team",
        repo: "repo",
        branch: "refs/heads/feature/git",
        secretRef: "private",
      },
      { host: "github.com", limit: 1 },
      true,
    );
    expect(screen.getByRole("status")).toHaveTextContent("abcdef01");
    expect(onVerified).toHaveBeenLastCalledWith(true);
  });

  it("does not select the first branch when the default is not listed", () => {
    branches.mockReturnValue({
      isSuccess: true,
      data: { branches: [{ name: "feature/a", isDefault: false, commitSha: "12345678" }] },
    });
    render(<Form />);
    connect();
    expect(onVerified).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole("combobox")).toHaveValue("");
    expect(screen.getByRole("alert")).toHaveTextContent(
      t("Default branch not listed. Choose a branch or type its full name."),
    );
  });

  it("discards verification and credentials when switching hosts", () => {
    render(<Form />);
    connect();
    const field = screen.getByPlaceholderText("https://github.com/owner/repo");
    fireEvent.change(field, { target: { value: "https://github.com/team/repo?token=bad" } });
    expect(screen.getByRole("button", { name: t("Connect repository") })).toBeDisabled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    fireEvent.change(field, { target: { value: "https://gitlab.com/org/team/repo.git" } });
    expect(screen.queryByText("Private credentials")).not.toBeInTheDocument();
    expect(onVerified).toHaveBeenLastCalledWith(false);
    connect();
    expect(branches).toHaveBeenLastCalledWith(
      "default",
      {
        owner: "org/team",
        repository: "repo",
        includeDefault: true,
      },
      { host: "gitlab.com", limit: 100 },
      true,
    );
  });

  it.each([{ isError: true }, { isSuccess: true, data: { branches: [] } }])(
    "keeps failed or empty connections unverified and allows retry",
    (result) => {
      branches.mockReturnValue({ ...result, refetch });
      render(<Form />);
      connect();
      expect(onVerified).toHaveBeenLastCalledWith(false);
      expect(screen.getByRole("alert")).toBeInTheDocument();
      connect();
      expect(refetch).toHaveBeenCalledOnce();
    },
  );
});

describe("Read-only repository summary", () => {
  it.each(["codeup.aliyun.com", "gitee.com", "gitlab.com"])(
    "queries only the selected branch on %s without credentials",
    (host) => {
      const repository = {
        url: `https://${host}/group/sub/repo.git`,
        branch: "v1",
        appPath: "/my-agent",
        secretRef: "private",
      };
      commits.mockReturnValue({
        data: { commits: [{ sha: "0123456789abcd", timestamp: "0001-01-01T00:00:00Z" }] },
        refetch,
      });
      expect(isLinkOnlyRepository(repository.url, "demo")).toBe(true);
      render(
        <ThemeProvider theme={theme}>
          <RepositorySummary orgName="default" repository={repository} />
        </ThemeProvider>,
      );
      expect(commits).toHaveBeenLastCalledWith(
        "default",
        {
          owner: "group/sub",
          repo: "repo",
          branch: "refs/heads/v1",
        },
        { host, limit: 50 },
        true,
      );
      expect(screen.getByText("01234567")).toBeInTheDocument();
      expect(screen.queryByText(/0001/)).not.toBeInTheDocument();
      expect(
        screen.getByText(t("Only the latest commit on this branch is available.")),
      ).toBeInTheDocument();
      expect(screen.getByRole("link")).toHaveAttribute("href", `https://${host}/group/sub/repo`);
    },
  );
  it("allows only the designated local GitHub example to build", () => {
    const url = "https://github.com/team/repo";
    config.gitLinkOnly = true;
    try {
      expect(isLinkOnlyRepository(url, "demo")).toBe(false);
      expect(isLinkOnlyRepository(url, "new-agent")).toBe(true);
    } finally {
      config.gitLinkOnly = false;
    }
  });
});
