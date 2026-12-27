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

import type { ComponentProps, ReactNode } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTheme, ThemeProvider } from "@wso2/oxygen-ui";
import { t } from "@agent-management-platform/types";
import type { InternalAgentForm } from "../forms/InternalAgentForm";
import { InternalAgentFlow } from "./InternalAgentFlow";

const { config, create, navigate } = vi.hoisted(() => ({
  config: { gitLinkOnly: false },
  create: vi.fn(),
  navigate: vi.fn(),
}));

vi.mock("@agent-management-platform/types", async (original) => ({
  ...(await original<typeof import("@agent-management-platform/types")>()),
  globalConfig: config,
}));
vi.mock("@agent-management-platform/api-client", () => ({
  useCreateAgent: () => ({ mutate: create }),
  useGetDeploymentPipeline: () => ({}),
}));
vi.mock("react-router-dom", async (original) => ({
  ...(await original<typeof import("react-router-dom")>()),
  useNavigate: () => navigate,
  useParams: () => ({ orgId: "default", projectId: "default" }),
}));
vi.mock("@agent-management-platform/views", () => ({
  PageLayout: ({ children }: { children: ReactNode }) => children,
  useFormValidation: (schema: { safeParse: (value: unknown) => { success: boolean } }) => ({
    errors: {},
    validateForm: (value: unknown) => schema.safeParse(value).success,
  }),
}));

// Simulate a user switching from a private GitHub repo with existing runtime settings.
vi.mock("../forms/InternalAgentForm", () => ({
  InternalAgentForm: ({
    formData,
    setFormData,
    onVerified,
  }: ComponentProps<typeof InternalAgentForm>) => (
    <>
      {["github.com", "gitlab.com"].map((host) => (
        <button
          key={host}
          onClick={() =>
            setFormData({
              ...formData,
              name: "my-agent",
              displayName: "My Agent",
              repositoryUrl: `https://${host}/team/repo.git`,
              gitSecretRef: "private",
              branch: "release/one",
              appPath: "/subdir",
              languageVersion: "3.11",
              env: [{ key: "TOKEN", value: "hidden", isSensitive: true }],
              files: [{ key: "FILE", mountPath: "/file", value: "hidden", isSensitive: true }],
            })
          }
        >
          {host}
        </button>
      ))}
      <button onClick={() => onVerified(true)}>verify</button>
    </>
  ),
}));

describe("InternalAgentFlow repository linking", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    config.gitLinkOnly = false;
  });
  const mount = (host: string) => {
    render(
      <ThemeProvider theme={createTheme()}>
        <InternalAgentFlow />
      </ThemeProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: host }));
  };
  const link = () => screen.getByRole("button", { name: t("Link repository only") });

  it.each([
    ["github.com", true, null],
    ["gitlab.com", false, null],
    ["github.com", false, "private"],
  ] as const)(
    "links %s (local %s) without sending runtime configuration",
    (host, local, secretRef) => {
      config.gitLinkOnly = local;
      mount(host);
      expect(link()).toBeDisabled();
      if (!secretRef)
        expect(screen.queryByRole("button", { name: t("Deploy") })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "verify" }));
      fireEvent.click(link());
      expect(create).toHaveBeenCalledTimes(1);
      const [request, handlers] = create.mock.calls[0];
      expect(request.linkOnly).toBe(true);
      expect(request.body.provisioning.repository).toEqual({
        url: `https://${host}/team/repo.git`,
        branch: "release/one",
        appPath: "/subdir",
        secretRef,
      });
      expect(request.body.configurations).toEqual({ enableAutoInstrumentation: false });
      expect(request.body.modelConfig).toBeUndefined();
      expect(request.body.mcpConfig).toBeUndefined();
      handlers.onSuccess();
      expect(navigate).toHaveBeenCalledWith(expect.stringMatching(/\/my-agent\/build\/?$/));
    },
  );

  it("preserves existing GitHub deploy behavior", () => {
    mount("github.com");
    fireEvent.click(screen.getByRole("button", { name: t("Deploy") }));
    const [request, handlers] = create.mock.calls[0];
    expect(request.linkOnly).toBe(false);
    expect(request.body.configurations.env).toHaveLength(1);
    handlers.onSuccess();
    expect(navigate).toHaveBeenCalledWith(expect.stringMatching(/\?setup=true$/));
  });
});
