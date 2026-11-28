import type { Actor, BusinessConfig, RoleConfig, ScenarioPack } from './types';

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
  return {
    businesses,
    scenarios,
    getBusiness(id) {
      const found = businesses.find((business) => business.id === id);
      if (!found) throw new Error(`Unknown business ${id}.`);
      return found;
    },
    getScenario(businessId, scenarioId) {
      const found = scenarios.find(
        (scenario) => scenario.businessId === businessId && scenario.id === scenarioId,
      );
      if (!found) throw new Error(`Unknown scenario ${scenarioId} for ${businessId}.`);
      return found;
    },
    listScenarios(businessId) {
      return scenarios.filter((scenario) => scenario.businessId === businessId);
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
