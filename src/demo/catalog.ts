import { demoMarketplace } from '../config/demoMarketplace';
import { createRegistry, type Registry } from '../core/registry';
import { orderExceptions } from '../scenarios/orderExceptions/pack';

/** V1 ships one business and one scenario. The registry can hold more. */
export const demoRegistry: Registry = createRegistry([demoMarketplace], [orderExceptions]);

export const DEMO_BUSINESS_ID = demoMarketplace.id;
export const DEMO_SCENARIO_ID = orderExceptions.id;
