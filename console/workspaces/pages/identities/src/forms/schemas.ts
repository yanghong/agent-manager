/**
 * Copyright (c) 2026, WSO2 LLC. (https://www.wso2.com).
 *
 * WSO2 LLC. licenses this file to you under the Apache License,
 * Version 2.0 (the "License"); you may not use this file except
 * in compliance with the License. You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import { t } from "@agent-management-platform/types";
import { z } from "zod";

// Shared Zod schemas + value types for the identity creation flows. Mirrors the
// canonical pattern used by add-new-project/src/form/schema.ts so these forms
// validate identically (field-level on change, whole-form on submit) via the
// shared useFormValidation hook.

export interface CreateRoleFormValues {
  name: string;
  description?: string;
}

export const createRoleSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, t('Name is required'))
    .max(50, t('Name must be at most 50 characters')),
  description: z.string().trim().optional(),
});

export interface CreateGroupFormValues {
  name: string;
  description?: string;
}

export const createGroupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, t('Name is required'))
    .max(50, t('Name must be at most 50 characters')),
  description: z.string().trim().optional(),
});

export interface AddUserFormValues {
  username: string;
  password: string;
  firstName?: string;
  lastName?: string;
  email?: string;
}

export const addUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(1, t('Username is required'))
    .max(100, t('Username must be at most 100 characters'))
    .regex(/^\S+$/, t('Username cannot contain spaces')),
  password: z
    .string()
    .min(1, t('Password is required'))
    .min(8, t('Password must be at least 8 characters')),
  firstName: z.string().trim().optional(),
  lastName: z.string().trim().optional(),
  email: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || z.string().email().safeParse(v).success, {
      message: t('Enter a valid email address'),
    }),
});

export interface InviteUserFormValues {
  email: string;
}

export const inviteUserSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, t('Email is required'))
    .email(t('Enter a valid email address')),
});
