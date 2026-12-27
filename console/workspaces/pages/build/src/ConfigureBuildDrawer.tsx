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
  Box,
  Button,
  Card,
  CardContent,
  Typography,
  Collapse,
  Alert,
  Divider,
  useTheme,
  Form,
} from "@wso2/oxygen-ui";
import { Settings, CheckCircle, Circle } from "@wso2/oxygen-ui-icons-react";
import {
  DrawerWrapper,
  DrawerHeader,
  DrawerContent,
  TextInput,
  useFormValidation,
  BuildpackIcon,
} from "@agent-management-platform/views";
import { z } from "zod";
import { useUpdateAgentBuildParameters } from "@agent-management-platform/api-client";
import {
  t,
  AgentResponse,
  UpdateAgentBuildParametersRequest,
  InputInterfaceType,
  globalConfig,
  isValidGitBranch,
  parseGitRepository,
} from "@agent-management-platform/types";
import { useEffect, useCallback, useMemo, useState } from "react";
import { GitRepositoryFields, isLinkOnlyRepository } from "@agent-management-platform/shared-component";
import { GitSecretSelect } from "./components/GitSecretSelect";

interface ConfigureBuildDrawerProps {
  open: boolean;
  onClose: () => void;
  agent: AgentResponse;
  orgId: string;
  projectId: string;
}

interface ConfigureBuildFormValues {
  repositoryUrl: string;
  branch: string;
  appPath: string;
  gitSecretRef?: string;
  runCommand?: string;
  language: string;
  languageVersion?: string;
  dockerfilePath?: string;
  interfaceType: InputInterfaceType;
  port?: number;
  basePath?: string;
  openApiPath?: string;
}

const buildFields = z.object({
  repositoryUrl: z
    .string()
    .trim()
    .min(1, t('Repository URL is required'))
    .url(t('Must be a valid URL'))
    .refine((url) => !!parseGitRepository(url), {
      message: t("Enter an HTTPS clone URL without credentials, query parameters or fragments."),
    }),
  branch: z.string().trim().min(1, t('Branch is required')).refine(isValidGitBranch, {
    message: t("Branch is not a valid git branch name"),
  }),
  gitSecretRef: z.string().optional(),
  appPath: z
    .string()
    .trim()
    .min(1, t('App path is required'))
    .refine((value) => value.startsWith("/"), {
      message: t('App path must start with /'),
    })
    .refine((value) => !/\.\./.test(value), {
      message: t('Path traversal is not allowed'),
    })
    .refine((value) => /^\/[A-Za-z0-9._\-/]*$/.test(value), {
      message: t('App path can only contain letters, numbers, ., _, -, and /'),
    })
    .refine(
      (value) => {
        if (value === "/") return true;
        return !value.endsWith("/");
      },
      { message: t('App path must be a valid path (use / for root directory)') },
    ),
  runCommand: z.string().trim().optional(),
  language: z.string().trim().min(1, t('Language is required')),
  languageVersion: z.string().trim().optional(),
  dockerfilePath: z.string().trim().optional(),
  interfaceType: z.enum(["DEFAULT", "CUSTOM"]),
  port: z
    .union([z.number(), z.string(), z.undefined()])
    .transform((val) => {
      if (val === "" || val === null || val === undefined) return undefined;
      return typeof val === "string" ? Number(val) : val;
    })
    .optional(),
  basePath: z.string().trim().optional(),
  openApiPath: z.string().trim().optional(),
});

// The build and interface refinements apply only when those settings are editable.
const configureBuildSchema = buildFields.refine(
  (data) => {
    if (data.interfaceType === "CUSTOM" && !data.port) {
      return false;
    }
    return true;
  },
  { message: t('Port is required when using custom interface'), path: ["port"] }
).refine(
  (data) => {
    if (data.interfaceType === "CUSTOM" && data.port !== undefined) {
      if (isNaN(data.port)) return false;
      if (data.port < 1 || data.port > 65535) return false;
    }
    return true;
  },
  { message: t('Port must be between 1 and 65535'), path: ["port"] }
).refine(
  (data) => {
    if (data.interfaceType === "CUSTOM" && !data.basePath) {
      return false;
    }
    return true;
  },
  { message: t('Base path is required when using custom interface'), path: ["basePath"] }
).refine(
  (data) => {
    if (data.interfaceType === "CUSTOM" && !data.openApiPath) {
      return false;
    }
    return true;
  },
  { message: t('OpenAPI spec path is required when using custom interface'), path: ["openApiPath"] }
).refine(
  (data) => {
    if (data.language === 'python' && !data.runCommand?.trim()) {
      return false;
    }
    return true;
  },
  { message: t('Start Command is required for Python agents'), path: ['runCommand'] }
).refine(
  (data) => {
    if (data.language === 'python' && !data.languageVersion?.trim()) {
      return false;
    }
    return true;
  },
  { message: t('Python version is required for Python agents'), path: ['languageVersion'] }
).refine(
  (data) => {
    if (data.language === 'docker' && !data.dockerfilePath?.trim()) {
      return false;
    }
    return true;
  },
  { message: t('Dockerfile path is required for Docker agents'), path: ['dockerfilePath'] }
).refine(
  (data) => {
    if (data.language === 'docker' && data.dockerfilePath?.trim() && !data.dockerfilePath.startsWith('/')) {
      return false;
    }
    return true;
  },
  { message: t('Dockerfile path must start with /'), path: ['dockerfilePath'] }
);

const languageOptions = [
  { label: "Python", value: "python" },
  { label: "Ballerina", value: "ballerina" },
  { label: "Docker", value: "docker" },
];

const inputInterfaces = [
  {
    label: t('Chat Agent'),
    description: t('Standard chat interface with /chat endpoint on port 8000'),
    value: "DEFAULT" as const,
  },
  {
    label: t('Custom API Agent'),
    description:
      t('Custom HTTP API with user-specified OpenAPI specification and port configuration'),
    value: "CUSTOM" as const,
  },
];

export function ConfigureBuildDrawer({
  open,
  onClose,
  agent,
  orgId,
  projectId,
}: ConfigureBuildDrawerProps) {
  const theme = useTheme();
  const isPrivateRepoEnabled = globalConfig.featureFlags?.enablePrivateRepoSupport === true;
  const isCustomInterface =
    !!agent.inputInterface?.schema?.path ||
    !!agent.inputInterface?.port ||
    !!agent.inputInterface?.basePath ||
    agent.agentType?.subType === "custom-api";
  const resolvedInterfaceType: InputInterfaceType =
    agent.agentType?.subType === "custom-api"
      ? "CUSTOM"
      : agent.agentType?.subType === "chat-api"
        ? "DEFAULT"
        : isCustomInterface
          ? "CUSTOM"
          : "DEFAULT";
  const repo = agent.provisioning?.repository;
  const buildpackConfig = agent.build?.type === 'buildpack' ? agent.build.buildpack : undefined;
  const dockerConfig = agent.build?.type === 'docker' ? agent.build.docker : undefined;
  const inputInterface = agent.inputInterface;
  const buildDefaults = useMemo(
    () => ({
      repositoryUrl: repo?.url || "",
      branch: repo?.branch || "",
      appPath: repo?.appPath || "/",
      gitSecretRef: repo?.secretRef ?? "",
      runCommand: buildpackConfig?.runCommand ?? "python main.py",
      language:
        buildpackConfig?.language && buildpackConfig.language !== ""
          ? buildpackConfig?.language
          : agent.build?.type === 'docker'
            ? "docker"
            : "python",
      languageVersion: buildpackConfig?.languageVersion ?? "3.11",
      dockerfilePath: dockerConfig?.dockerfilePath ?? "/Dockerfile",
      interfaceType: resolvedInterfaceType,
      port: inputInterface?.port,
      basePath: inputInterface?.basePath ?? "",
      openApiPath: inputInterface?.schema?.path ?? "",
    }),
    [
      repo?.url,
      repo?.branch,
      repo?.appPath,
      repo?.secretRef,
      buildpackConfig?.runCommand,
      buildpackConfig?.language,
      buildpackConfig?.languageVersion,
      dockerConfig?.dockerfilePath,
      agent.build?.type,
      inputInterface?.port,
      inputInterface?.basePath,
      inputInterface?.schema?.path,
      resolvedInterfaceType,
    ],
  );
  
  const [formData, setFormData] = useState<ConfigureBuildFormValues>(buildDefaults);
  const linkOnly = isLinkOnlyRepository(formData.repositoryUrl, agent.name);
  const [verified, setVerified] = useState(false);
  const needsCheck = !verified && (
    formData.repositoryUrl !== buildDefaults.repositoryUrl ||
    formData.branch !== buildDefaults.branch ||
    formData.gitSecretRef !== buildDefaults.gitSecretRef
  );
  const { errors, validateField, validateForm, clearErrors, setFieldError } =
    useFormValidation<ConfigureBuildFormValues>(linkOnly ? buildFields : configureBuildSchema);

  const { mutate: updateBuildParameters, isPending } = useUpdateAgentBuildParameters(linkOnly);

  // Reset form when drawer opens or agent changes
  useEffect(() => {
    if (open) {
      setFormData(buildDefaults);
      clearErrors();
    }
  }, [open, buildDefaults, clearErrors]);

  const handleFieldChange = useCallback(
    (
      field: keyof ConfigureBuildFormValues,
      value: string | number | boolean | InputInterfaceType | undefined
    ) => {
    setFormData(prevData => {
      const newData: ConfigureBuildFormValues = { ...prevData, [field]: value };

      const error = validateField(field, value, newData);
      setFieldError(field, error);

      // When language changes, clear errors for conditional fields and re-validate
      if (field === 'language') {
        if (value === 'python') {
          setFieldError('dockerfilePath', undefined);
          // Re-validate Python fields
          const runCommandError = validateField('runCommand', newData.runCommand, newData);
          const languageVersionError = validateField('languageVersion', newData.languageVersion, newData);
          setFieldError('runCommand', runCommandError);
          setFieldError('languageVersion', languageVersionError);
        } else if (value === 'docker') {
          setFieldError('runCommand', undefined);
          setFieldError('languageVersion', undefined);
          // Re-validate Docker fields
          const dockerfilePathError = validateField('dockerfilePath', newData.dockerfilePath, newData);
          setFieldError('dockerfilePath', dockerfilePathError);
        } else if (value === 'ballerina') {
          // Switching to Ballerina - no conditional fields are required, so clear
          // any stale Python/Docker errors from the now-hidden fields.
          setFieldError('runCommand', undefined);
          setFieldError('languageVersion', undefined);
          setFieldError('dockerfilePath', undefined);
        }
      }

      return newData;
    });
  }, [validateField, setFieldError]);

  const handleSelectInterface = useCallback(
    (value: InputInterfaceType) => {
      let newData: ConfigureBuildFormValues | null = null;
      setFormData(prevData => {
        newData = {
          ...prevData,
          interfaceType: value,
          ...(value === "DEFAULT" ? {
            openApiPath: "",
            port: undefined,
            basePath: "/",
          } : {}),
        };
        return newData;
      });
      
      if (newData) {
        const error = validateField('interfaceType', value, newData);
        setFieldError('interfaceType', error);
      }
    },
    [validateField, setFieldError],
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!validateForm(formData) || needsCheck) {
      return;
    }

    const nextAgentType = agent.agentType
      ? {
          ...agent.agentType,
          subType: formData.interfaceType === "CUSTOM" ? "custom-api" : "chat-api",
        }
      : {
          type: "agent-api",
          subType: formData.interfaceType === "CUSTOM" ? "custom-api" : "chat-api",
        };

    const buildParametersPayload: UpdateAgentBuildParametersRequest = {
      provisioning: {
        type: agent.provisioning.type,
        repository: {
          url: formData.repositoryUrl.trim(),
          branch: formData.branch.trim(),
          appPath: formData.appPath.trim(),
          secretRef: !globalConfig.gitLinkOnly && parseGitRepository(formData.repositoryUrl)?.host === "github.com"
            ? formData.gitSecretRef || null : null,
        },
      },
      agentType: linkOnly ? agent.agentType : nextAgentType,
      build: linkOnly ? agent.build : formData.language === "docker"
        ? {
            type: "docker" as const,
            docker: { dockerfilePath: formData.dockerfilePath ?? "./Dockerfile" }
          }
        : formData.language === "ballerina"
        // Ballerina resolves its distribution version from Ballerina.toml, so no
        // language version or start command is collected in the UI.
        ? {
            type: "buildpack" as const,
            buildpack: { language: "ballerina" },
          }
        : {
            type: "buildpack" as const,
            buildpack: {
              language: formData.language || "python",
              languageVersion: formData.languageVersion || "",
              runCommand: formData.runCommand || "",
            },
          },
      inputInterface: linkOnly ? agent.inputInterface : {
        type: "HTTP",
        ...(formData.interfaceType === "CUSTOM"
          ? {
              port: Number(formData.port),
              basePath: formData.basePath || "/",
              schema: {
                path: formData.openApiPath || "",
              },
            }
          : {}),
      },
    };

    updateBuildParameters(
      {
        params: {
          orgName: orgId,
          projName: projectId,
          agentName: agent.name,
        },
        body: buildParametersPayload,
      },
      {
        onSuccess: () => {
          clearErrors();
          onClose();
        },
      },
    );
  };

  return (
    <DrawerWrapper open={open} onClose={onClose}>
      <DrawerHeader
        icon={<Settings size={24} />}
        title={linkOnly ? t('Configure repository') : t('Configure Build')}
        onClose={onClose}
      />
      <DrawerContent>
        <form onSubmit={handleSubmit}>
          <Box display="flex" flexDirection="column" gap={2} flexGrow={1}>
            <Card variant="outlined">
              <CardContent
                sx={{ gap: 1, display: "flex", flexDirection: "column" }}
              >
                <Typography variant="h5">{t("Link Git repository")}</Typography>
                <GitRepositoryFields
                  orgName={orgId}
                  repositoryUrl={formData.repositoryUrl}
                  branch={formData.branch}
                  appPath={formData.appPath}
                  gitSecretRef={formData.gitSecretRef}
                  errors={errors}
                  onChange={handleFieldChange}
                  onVerified={setVerified}
                  editing={formData.repositoryUrl === buildDefaults.repositoryUrl}
                  disabled={isPending}
                  credentials={isPrivateRepoEnabled && (
                    <GitSecretSelect
                      orgId={orgId}
                      value={formData.gitSecretRef}
                      onChange={(value) => handleFieldChange('gitSecretRef', value)}
                      error={errors.gitSecretRef}
                      disabled={isPending}
                    />
                  )}
                />
                {needsCheck && (
                  <Alert severity="info">{t("Connect a repository and verify a branch before linking.")}</Alert>
                )}
              </CardContent>
            </Card>

            {!linkOnly && (
              <Card variant="outlined">
              <CardContent
                sx={{ gap: 1, display: "flex", flexDirection: "column" }}
              >
                <Typography variant="h5">{t('Build Details')}</Typography>
                <Box display="flex" flexDirection="column" gap={1}>
                  <Box display="flex" flexDirection="row" gap={1}>
                    {
                      languageOptions.map((type) => {
                        const isSelected = formData.language === type.value;
                        return (
                          <Form.CardButton
                            key={type.value}
                            onClick={() => handleFieldChange('language', type.value)}
                            selected={isSelected}
                          >
                            <Form.CardHeader title={<Form.Stack direction="row" spacing={2} justifyContent="center" alignItems="center">
                              <BuildpackIcon  language={type.value} />
                              <Form.Body>{type.label}</Form.Body>
                            </Form.Stack>} />
                          </Form.CardButton>
                        );
                      })
                    }
                  </Box>
                  <Collapse in={formData.language === "python"}>
                    <Box display="flex" flexDirection="column" gap={1}>
                      <TextInput
                        placeholder="3.11"
                        label={t('Language Version')}
                        fullWidth
                        size="small"
                        value={formData.languageVersion}
                        onChange={(e) => handleFieldChange('languageVersion', e.target.value)}
                        error={!!errors.languageVersion}
                        helperText={errors.languageVersion || t('e.g., 3.11, 20, 1.21')}
                        disabled={isPending}
                      />
                      <TextInput
                        placeholder="python main.py"
                        label={t('Start Command')}
                        fullWidth
                        size="small"
                        value={formData.runCommand}
                        onChange={(e) => handleFieldChange('runCommand', e.target.value)}
                        error={!!errors.runCommand}
                        helperText={
                          errors.runCommand ||
                          t('Dependencies auto-install from package.json, requirements.txt, or pyproject.toml')
                        }
                        disabled={isPending}
                      />

                    </Box>
                  </Collapse>
                  <Collapse in={formData.language === "docker"}>
                    <TextInput
                      placeholder="./Dockerfile"
                      label={t('Dockerfile Path')}
                      fullWidth
                      size="small"
                      value={formData.dockerfilePath}
                      onChange={(e) => handleFieldChange('dockerfilePath', e.target.value)}
                      error={!!errors.dockerfilePath}
                      helperText={
                        errors.dockerfilePath ||
                        t('Path to Dockerfile in your repository')
                      }
                      disabled={isPending}
                    />
                  </Collapse>
                </Box>
              </CardContent>
              </Card>
            )}

            {!linkOnly && (
              <Card variant="outlined">
                <CardContent
                  sx={{ gap: 1, display: "flex", flexDirection: "column" }}
                >
                  <Typography variant="h5">{t('Agent Interface')}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {t('How your agent receives requests')}
                  </Typography>
                  <Box display="flex" flexDirection="column" gap={1}>
                    <Box display="flex" flexDirection="row" gap={1}>
                      {inputInterfaces.map((interfaceOption) => (
                        <Card
                          key={interfaceOption.value}
                          variant="outlined"
                          onClick={() =>
                            handleSelectInterface(interfaceOption.value)
                          }
                          sx={{
                            maxWidth: 500,
                            cursor: "pointer",
                            flexGrow: 1,
                            transition: theme.transitions.create([
                              "background-color",
                              "border-color",
                            ]),
                            "&.MuiCard-root": {
                              backgroundColor:
                              formData.interfaceType === interfaceOption.value
                                ? "background.default"
                                : "action.paper",
                            borderColor:
                              formData.interfaceType === interfaceOption.value
                                ? "primary.main"
                                : "divider",
                            "&:hover": {
                              backgroundColor: "background.default",
                              borderColor: "primary.main",
                            },
                          },
                        }}
                      >
                        <CardContent sx={{ height: "100%" }}>
                          <Box
                            display="flex"
                            flexDirection="row"
                            alignItems="center"
                            height="100%"
                            gap={1}
                          >
                            <Box>
                              {formData.interfaceType === interfaceOption.value ? (
                                <CheckCircle size={16} />
                              ) : (
                                <Circle size={16} />
                              )}
                            </Box>
                            <Divider orientation="vertical" flexItem />
                            <Box>
                              <Typography variant="h6">
                                {interfaceOption.label}
                              </Typography>
                              <Typography variant="caption">
                                {interfaceOption.description}
                              </Typography>
                            </Box>
                          </Box>
                        </CardContent>
                      </Card>
                    ))}
                  </Box>
                  <Collapse in={formData.interfaceType === "DEFAULT"}>
                    <Alert severity="info">
                      {t('Uses the standard chat interface:')}{" "}
                      <strong>POST /chat</strong> {t('on port')}{" "}
                      <strong>8000</strong>
                      <br />
                      {t('Request:')}{" "}
                      <code>{`{message: string, session_id: string, context: JSON}`}</code>
                      <br />
                      {t('Response:')} <code>{`{response: string}`}</code>
                    </Alert>
                  </Collapse>
                  <Collapse in={formData.interfaceType === "CUSTOM"}>
                    <Box display="flex" flexDirection="column" gap={1}>
                      <Box display="flex" flexDirection="row" gap={1}>
                        <Box
                          display="flex"
                          flexDirection="column"
                          flexGrow={1}
                        >
                          <TextInput
                            label={t('OpenAPI Spec Path')}
                            placeholder="/openapi.yaml"
                            required={formData.interfaceType === "CUSTOM"}
                            fullWidth
                            size="small"
                            value={formData.openApiPath || ""}
                            onChange={(e) => handleFieldChange('openApiPath', e.target.value)}
                            error={!!errors.openApiPath}
                            helperText={
                              errors.openApiPath ||
                              t('Path to OpenAPI schema file in your repository')
                            }
                            disabled={isPending}
                          />
                        </Box>
                        <Box>
                          <TextInput
                            label={t('Port')}
                            placeholder="8080"
                            required={formData.interfaceType === "CUSTOM"}
                            value={formData.port ?? ""}
                            onChange={(e) => {
                              const next = e.target.value;
                              if (/^\d*$/.test(next)) {
                                handleFieldChange('port', next === "" ? undefined : Number(next));
                              }
                            }}
                            size="small"
                            type="number"
                            error={!!errors.port}
                            helperText={
                              errors.port ||
                              (formData.port ? undefined : t('Port is required'))
                            }
                            disabled={isPending}
                          />
                        </Box>
                      </Box>
                      <Box>
                        <TextInput
                          label={t('Base Path')}
                          placeholder="/"
                          required={formData.interfaceType === "CUSTOM"}
                          fullWidth
                          size="small"
                          value={formData.basePath || ""}
                          onChange={(e) => handleFieldChange('basePath', e.target.value)}
                          error={!!errors.basePath}
                          helperText={
                            errors.basePath ||
                            t('API base path (e.g., / or /api/v1)')
                          }
                          disabled={isPending}
                        />
                      </Box>
                    </Box>
                  </Collapse>
                </Box>
              </CardContent>
              </Card>
            )}

            <Box display="flex" justifyContent="flex-end" gap={1} mt={2}>
              <Button
                variant="outlined"
                color="inherit"
                onClick={onClose}
                disabled={isPending}
              >
                {t('Cancel')}
              </Button>
              <Button
                type="submit"
                variant="contained"
                color="primary"
                disabled={isPending || needsCheck}
              >
                {isPending ? t('Updating...') : linkOnly ? t('Save repository') : t('Update Build Configuration')}
              </Button>
            </Box>
          </Box>
        </form>
      </DrawerContent>
    </DrawerWrapper>
  );
}
