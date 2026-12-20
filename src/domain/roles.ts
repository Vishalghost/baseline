export type Role = 'landlord' | 'tenant';

export const ROLES: readonly Role[] = ['landlord', 'tenant'] as const;

export const ROLE_LABEL: Record<Role, string> = {
  landlord: 'Landlord',
  tenant: 'Tenant',
};

export function otherRole(role: Role): Role {
  return role === 'landlord' ? 'tenant' : 'landlord';
}

export function isRole(value: unknown): value is Role {
  return value === 'landlord' || value === 'tenant';
}
