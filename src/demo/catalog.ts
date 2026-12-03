import { demoMarketplace } from '../config/demoMarketplace';
import { harborGoods } from '../config/harborGoods';
import { createRegistry, type Registry } from '../core/registry';
import { orderExceptions } from '../scenarios/orderExceptions/pack';

/** Two fictional businesses share the order_exceptions pack. */
export const demoRegistry: Registry = createRegistry([demoMarketplace, harborGoods], [orderExceptions]);

export const HARBOR_BUSINESS_ID = harborGoods.id;

export const DEMO_BUSINESS_ID = demoMarketplace.id;
export const DEMO_SCENARIO_ID = orderExceptions.id;
