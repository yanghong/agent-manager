/**
 * Copyright (c) 2026, WSO2 LLC. (https://www.wso2.com).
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

import { t } from "@agent-management-platform/types";
import { useState, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Form,
  TextField,
  Typography,
  Alert,
} from '@wso2/oxygen-ui';
import { useCreateGitSecret } from '@agent-management-platform/api-client';
import { useFormValidation } from '@agent-management-platform/views';
import { z } from 'zod';

interface CreateGitSecretModalProps {
  open: boolean;
  onClose: () => void;
  onSecretCreated: (secretName: string) => void;
}

const gitSecretSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, t("Name is required"))
    .min(2, t("Name must be at least 2 characters"))
    .max(25, t("Name must be at most 25 characters"))
    .refine(
      (value) => /^[a-zA-Z0-9][a-zA-Z0-9-]*[a-zA-Z0-9]$/.test(value) || value.length === 1,
      { message: t("Name must start and end with alphanumeric characters") }
    ),
  username: z.string().trim().min(1, t("Username is required")),
  password: z.string().min(1, t("Password/PAT is required")),
});

type FormState = z.infer<typeof gitSecretSchema>;

const initialFormState: FormState = {
  name: '',
  username: '',
  password: '',
};

export const CreateGitSecretModal = ({
  open,
  onClose,
  onSecretCreated,
}: CreateGitSecretModalProps) => {
  const { orgId } = useParams<{ orgId: string }>();
  const [formState, setFormState] = useState<FormState>(initialFormState);
  const { errors, validateForm, clearErrors, clearFieldError } =
    useFormValidation<FormState>(gitSecretSchema);

  const { mutate: createSecret, isPending, error, reset: resetMutation } = useCreateGitSecret();

  const handleFieldChange = useCallback(
    (field: keyof FormState, value: string) => {
      setFormState((prev) => ({ ...prev, [field]: value }));
      clearFieldError(field);
    },
    [clearFieldError]
  );

  const handleSubmit = useCallback(() => {
    if (!validateForm(formState)) {
      return;
    }

    createSecret(
      {
        params: { orgName: orgId },
        body: {
          name: formState.name.trim(),
          type: 'basic-auth',
          credentials: {
            username: formState.username.trim(),
            password: formState.password,
          },
        },
      },
      {
        onSuccess: () => {
          onSecretCreated(formState.name.trim());
          setFormState(initialFormState);
        },
      }
    );
  }, [formState, validateForm, createSecret, orgId, onSecretCreated]);

  const handleClose = useCallback(() => {
    if (isPending) {
      return;
    }

    setFormState(initialFormState);
    clearErrors();
    resetMutation();
    onClose();
  }, [onClose, clearErrors, resetMutation, isPending]);

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="sm" fullWidth>
      <DialogTitle>{t("Create Git Secret")}</DialogTitle>
      <DialogContent>
        <Form.Stack spacing={3} sx={{ mt: 1 }}>
          <Typography variant="body2" color="text.secondary">
            {t("Create a secret to authenticate with private Git repositories. This secret will be available for all projects in your organization.")}
          </Typography>

          {!!error && (
            <Alert severity="error">
              {t("Failed to create git secret. Please try again.")}
            </Alert>
          )}

          <Form.ElementWrapper label={t("Secret Name")} name="name">
            <TextField
              id="name"
              placeholder={t("e.g., my-github-pat")}
              value={formState.name}
              onChange={(e) => handleFieldChange('name', e.target.value)}
              error={!!errors.name}
              helperText={errors.name || t("A unique name for this secret")}
              fullWidth
            />
          </Form.ElementWrapper>

          <Form.ElementWrapper label={t("Username")} name="username">
            <TextField
              id="username"
              placeholder={t("e.g., your-github-username")}
              value={formState.username}
              onChange={(e) => handleFieldChange('username', e.target.value)}
              error={!!errors.username}
              helperText={errors.username || t("Your Git username")}
              fullWidth
            />
          </Form.ElementWrapper>

          <Form.ElementWrapper label={t("Personal Access Token")} name="password">
            <TextField
              id="password"
              placeholder="ghp_xxxxxxxxxxxx"
              type="password"
              value={formState.password}
              onChange={(e) => handleFieldChange('password', e.target.value)}
              error={!!errors.password}
              helperText={
                errors.password ||
                t("Your personal access token (PAT) with repo access")
              }
              fullWidth
            />
          </Form.ElementWrapper>
        </Form.Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={handleClose} disabled={isPending}>
          {t("Cancel")}
        </Button>
        <Button
          variant="contained"
          onClick={handleSubmit}
          disabled={isPending}
        >
          {isPending ? t("Creating...") : t("Create Secret")}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
