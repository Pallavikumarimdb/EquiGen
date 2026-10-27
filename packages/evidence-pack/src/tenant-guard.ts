/**
 * Multi-Tenant Boundary & Role Enforcement Guard (AC-15)
 * Enforces strict tenant data isolation and role boundaries.
 */

import { UserRole, AuditActor } from "./types.js";

export class TenantAccessViolationError extends Error {
  constructor(message: string) {
    super(`[TenantAccessViolation] ${message}`);
    this.name = "TenantAccessViolationError";
  }
}

export class RolePermissionViolationError extends Error {
  constructor(message: string) {
    super(`[RolePermissionViolation] ${message}`);
    this.name = "RolePermissionViolationError";
  }
}

export class TenantGuard {
  /**
   * Enforces that requesting actor's tenantId matches the resource tenantId (AC-15)
   */
  public static assertTenantAccess(
    requestingTenantId: string,
    resourceTenantId: string,
    resourceType = "Model"
  ): void {
    if (requestingTenantId !== resourceTenantId) {
      throw new TenantAccessViolationError(
        `Cross-tenant access blocked: Tenant '${requestingTenantId}' cannot access ${resourceType} belonging to Tenant '${resourceTenantId}'.`
      );
    }
  }

  /**
   * Enforces role requirements for privileged actions (e.g. final sign-off) (AC-15)
   */
  public static assertRole(
    actor: AuditActor,
    requiredRole: UserRole | UserRole[],
    actionName = "This action"
  ): void {
    const allowed = Array.isArray(requiredRole) ? requiredRole : [requiredRole];
    if (!allowed.includes(actor.role) && actor.role !== "admin") {
      throw new RolePermissionViolationError(
        `${actionName} requires role [${allowed.join(", ")}], but actor '${actor.name}' has role '${actor.role}'.`
      );
    }
  }
}
