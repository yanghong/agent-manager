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

import React, { useCallback, useMemo, useState } from "react";
import { Alert, Form } from "@wso2/oxygen-ui";
import { PageLayout, useFormValidation } from "@agent-management-platform/views";
import { generatePath, useNavigate, useParams } from "react-router-dom";
import {
  t,
  absoluteRouteMap,
  globalConfig,
  parseGitRepository,
  OrgProjPathParams,
} from "@agent-management-platform/types";
import { useCreateAgent, useGetDeploymentPipeline } from "@agent-management-platform/api-client";
import { createAgentSchema, type CreateAgentFormValues, type LLMProviderFormEntry, type MCPProxyFormEntry } from "../form/schema";
import { InternalAgentForm } from "../forms/InternalAgentForm";
import { CreateButtons } from "./CreateButtons";
import {
  buildAgentCreationPayload,
  findLowestEnvironmentName,
  hasMultipleEnvironments,
} from "../utils/buildAgentPayload";
import {
  hasUnresolvedMCPSecurity,
  mcpEntryVarNames,
} from "../utils/mcpEnvVarNames";

const initialSource: CreateAgentFormValues = {
  deploymentType: "new" as const,
  enableAutoInstrumentation: true,
  // instrumentationVersion and languageVersion start undefined and get
  // populated by the form from the fetched agent-build-options.
  instrumentationVersion: undefined,
  name: "",
  displayName: "",
  description: "",
  repositoryUrl: "",
  branch: "main",
  appPath: "/",
  runCommand: "python main.py",
  language: "python",
  languageVersion: undefined,
  dockerfilePath: "/Dockerfile",
  interfaceType: "DEFAULT" as const,
  port: "" as unknown as number,
  basePath: "/",
  openApiPath: "",
  env: [],
  files: [],
};

export const InternalAgentFlow: React.FC = () => {
  const navigate = useNavigate();
  const { orgId, projectId } = useParams<{
    orgId: string;
    projectId?: string;
  }>();

  const [formData, setFormData] = useState<CreateAgentFormValues>(initialSource);
  const [verified, setVerified] = useState(false);
  const repository = parseGitRepository(formData.repositoryUrl);
  const linkOnly = !!globalConfig.gitLinkOnly || (!!repository && repository.host !== "github.com");

  const { errors, validateForm, setFieldError, validateField } =
    useFormValidation<CreateAgentFormValues>(createAgentSchema);

  const [llmProviders, setLLMProviders] = useState<LLMProviderFormEntry[]>([]);
  const [mcpProxies, setMCPProxies] = useState<MCPProxyFormEntry[]>([]);

  const { mutate: createAgent, isPending, error } = useCreateAgent();

  const params = useMemo<OrgProjPathParams>(
    () => ({
      orgName: orgId ?? "default",
      projName: projectId ?? "default",
    }),
    [orgId, projectId]
  );
  const { data: deploymentPipeline, isLoading: isDeploymentPipelineLoading } =
    useGetDeploymentPipeline(params);
  const initialEnvironmentName = useMemo(
    () => findLowestEnvironmentName(deploymentPipeline?.promotionPaths),
    [deploymentPipeline?.promotionPaths],
  );
  const multipleEnvironments = useMemo(
    () => hasMultipleEnvironments(deploymentPipeline?.promotionPaths),
    [deploymentPipeline?.promotionPaths],
  );
  // When the deployment pipeline spans multiple environments, the create-time
  // config (LLM providers, env vars, file mounts) applies only to the first
  // environment. Pass the name down so each section can show that hint.
  const firstEnvOnlyNotice = multipleEnvironments ? initialEnvironmentName : undefined;

  const handleCancel = useCallback(() => {
    navigate(
      generatePath(absoluteRouteMap.children.org.children.projects.path, {
        orgId: orgId ?? "",
        projectId: projectId ?? "default",
      })
    );
  }, [navigate, orgId, projectId]);

  const [lastSubmittedValidationErrors, setLastSubmittedValidationErrors] = useState<
    Record<string, string | undefined>
  >({});

  const submit = useCallback((saveOnly: boolean) => {
    if (saveOnly ? !verified : linkOnly) return;
    // Never forward credentials or runtime settings from hidden form controls.
    const source: CreateAgentFormValues = linkOnly ? {
      ...initialSource,
      name: formData.name,
      displayName: formData.displayName,
      description: formData.description,
      labels: formData.labels,
      repositoryUrl: formData.repositoryUrl,
      branch: formData.branch,
      appPath: formData.appPath,
      languageVersion: formData.languageVersion ?? "3.11",
    } : formData;
    if (!validateForm(source)) {
      setLastSubmittedValidationErrors(errors);
      return;
    } else {
      setLastSubmittedValidationErrors({});
    }

    if (!saveOnly && (llmProviders.length || mcpProxies.length) && !initialEnvironmentName) {
      setLastSubmittedValidationErrors({
        llmProvider: t("Unable to resolve the initial deployment environment for LLM provider / MCP Server configuration."),
      });
      return;
    }

    const payload = buildAgentCreationPayload(
      source,
      params,
      saveOnly ? [] : llmProviders,
      initialEnvironmentName,
      saveOnly ? [] : mcpProxies,
    );
    if (saveOnly) {
      payload.body.configurations = { enableAutoInstrumentation: false };
    }
    createAgent({ ...payload, linkOnly: saveOnly }, {
      onSuccess: () => {
        const routes = absoluteRouteMap.children.org.children.projects.children.agents;
        const path = generatePath(saveOnly ? routes.children.build.path : routes.path, {
          orgId: params.orgName ?? "",
          projectId: params.projName ?? "",
          agentId: payload.body.name,
        });
        navigate(saveOnly ? path : path + "?setup=true");
      },
      onError: (e: unknown) => {
        // eslint-disable-next-line no-console
        console.error("Failed to create agent:", e);
      },
    });
  }, [
    verified,
    linkOnly,
    validateForm,
    formData,
    createAgent,
    navigate,
    params,
    errors,
    llmProviders,
    mcpProxies,
    initialEnvironmentName,
  ]);


  const backHref = generatePath(
    absoluteRouteMap.children.org.children.projects.children.newAgent.children.create.path,
    { orgId: orgId ?? "", projectId: projectId ?? "default" },
  );

  return (
    <PageLayout
      title={t("Create a Platform-Hosted Agent")}
      description={linkOnly
        ? t("Connect a public repository and save the branch and project path without starting a build or deployment.")
        : t("Specify the source repository, select the agent type, and deploy it on the platform.")}
      disableIcon
      backHref={backHref}
      backLabel={t("Back to Source Type Selection")}
    >
      <Form.Stack spacing={3}>
        <InternalAgentForm
          linkOnly={linkOnly}
          onVerified={setVerified}
          formData={formData}
          setFormData={setFormData}
          errors={errors}
          setFieldError={setFieldError}
          validateField={validateField}
          llmProviders={llmProviders}
          setLLMProviders={setLLMProviders}
          mcpProxies={mcpProxies}
          setMCPProxies={setMCPProxies}
          initialEnvironmentName={initialEnvironmentName}
          isInitialEnvironmentLoading={isDeploymentPipelineLoading}
          firstEnvOnlyNotice={firstEnvOnlyNotice}
        />

        {!!error && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error instanceof Error ? error.message : t("Failed to create agent")}
          </Alert>
        )}

        <Alert severity="info">
          {verified
            ? linkOnly
              ? t("The platform will save the repository details without building or deploying the agent.")
              : t("Linking saves the source and build settings only. Runtime configuration is excluded.")
            : t("Connect a repository and verify a branch before linking.")}
        </Alert>
        <CreateButtons
          lastSubmittedValidationErrors={lastSubmittedValidationErrors}
          isPending={
            isPending ||
            (!linkOnly && isDeploymentPipelineLoading &&
              (llmProviders.length > 0 || mcpProxies.length > 0))
          }
          onCancel={handleCancel}
          onSubmit={() => submit(false)}
          onLink={() => submit(true)}
          linkOnly={linkOnly}
          canLink={verified}
          isNameEmpty={!formData.name.trim()}
          mode="deploy"
          hasUnresolvedMCPSecurity={hasUnresolvedMCPSecurity(mcpProxies)}
          hasLLMVarConflicts={(() => {
            const agentNameUpper = formData.displayName
              ? formData.displayName.toUpperCase().replace(/[^A-Z0-9]/g, "_")
              : "AGENT";
            const llmNames = [
              ...llmProviders.flatMap((e, i) => [
                e.urlVarName ?? `${agentNameUpper}_${i + 1}_URL`,
                e.apikeyVarName ?? `${agentNameUpper}_${i + 1}_API_KEY`,
              ]),
              ...mcpProxies.flatMap((e, i) => mcpEntryVarNames(e, i, agentNameUpper)),
            ];
            const llmNameSet = new Set(llmNames);
            // Duplicate LLM/MCP names
            if (llmNames.length !== llmNameSet.size) return true;
            // Duplicate env keys
            const envKeyList = (formData.env ?? [])
              .map((e) => e.key).filter((k): k is string => !!k);
            if (envKeyList.length !== new Set(envKeyList).size) return true;
            // Cross-conflict: env key matches an LLM/MCP name
            return envKeyList.some((k) => llmNameSet.has(k));
          })()}
        />
      </Form.Stack>
    </PageLayout>
  );
};
