import { enforcePlatformCaps } from './platform';
import type { Actor, BusinessConfig, RoleConfig, ScenarioPack } from './types';

function servesBusiness(scenario: ScenarioPack, businessId: string): boolean {
  if (scenario.businessId === businessId) return true;
  return scenario.businessIds?.includes(businessId) === true;
}

export interface Registry {
  businesses: BusinessConfig[];
  scenarios: ScenarioPack[];
  getBusiness(id: string): BusinessConfig;
  getScenario(businessId: string, scenarioId: string): ScenarioPack;
  listScenarios(businessId: string): ScenarioPack[];
  role(businessId: string, roleId: string): RoleConfig;
  actor(businessId: string, roleId: string): Actor;
}

export function createRegistry(businesses: BusinessConfig[], scenarios: ScenarioPack[]): Registry {
  for (const business of businesses) enforcePlatformCaps(business);
  return {
    businesses,
    scenarios,
    getBusiness(id) {
      const found = businesses.find((business) => business.id === id);
      if (!found) throw new Error(`Unknown business ${id}.`);
      return found;
    },
    getScenario(businessId, scenarioId) {
      const found = scenarios.find((scenario) => scenario.id === scenarioId && servesBusiness(scenario, businessId));
      if (!found) throw new Error(`Unknown scenario ${scenarioId} for ${businessId}.`);
      return found;
    },
    listScenarios(businessId) {
      return scenarios.filter((scenario) => servesBusiness(scenario, businessId));
    },
    role(businessId, roleId) {
      const business = this.getBusiness(businessId);
      const found = business.roles.find((role) => role.id === roleId);
      if (!found) throw new Error(`Unknown role ${roleId} on ${businessId}.`);
      return found;
    },
    actor(businessId, roleId) {
      const business = this.getBusiness(businessId);
      const found = business.actors.find((actor) => actor.roleId === roleId);
      if (!found) throw new Error(`No employee actor for role ${roleId} on ${businessId}.`);
      return found;
    },
  };
}
