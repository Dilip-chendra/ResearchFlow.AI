import { freeProviderRegistry } from '../gateway/providerRegistry';
import { worldBankAdapter } from './worldBankAdapter';
import { secEdgarAdapter } from './secEdgarAdapter';
import { rssAtomAdapter } from './rssAtomAdapter';
import { openAlexAdapter } from './openalexAdapter';
import { githubRestAdapter } from './githubRestAdapter';
import { fredAdapter } from './fredAdapter';
import { gleifAdapter } from './gleifAdapter';
import { hackerNewsAdapter } from './hackerNewsAdapter';
import { wikidataAdapter } from './wikidataAdapter';
import { frankfurterAdapter } from './frankfurterAdapter';
import { waybackAdapter } from './waybackAdapter';
import { blueskyAdapter } from './blueskyAdapter';
import { stackExchangeAdapter } from './stackExchangeAdapter';
import { imfAdapter } from './imfAdapter';
import { eurostatAdapter } from './eurostatAdapter';
import { oecdSdmxAdapter, usCensusAdapter, dataGovInAdapter } from './oecdCensusIndiaAdapters';
import { gdeltDocAdapter, arxivAdapter } from './monitoringProviders';
import {
  crossrefAdapter,
  npmRegistryAdapter,
  pypiJsonAdapter,
  wikimediaRestAdapter,
  usaSpendingAdapter,
  ukCompaniesHouseAdapter,
  patentsViewAdapter,
} from './phase3PublicAdapters';

let initialized = false;

export function initializeFreeProviders(): void {
  if (initialized) return;
  initialized = true;

  // Phase 1 Core Foundation (First 3 priority providers)
  freeProviderRegistry.registerAdapter(worldBankAdapter, { autoEnableIfConfigured: true });
  freeProviderRegistry.registerAdapter(secEdgarAdapter, { autoEnableIfConfigured: true });
  freeProviderRegistry.registerAdapter(rssAtomAdapter, { autoEnableIfConfigured: true });

  // Remaining Approved P0/P1 Providers
  freeProviderRegistry.registerAdapter(openAlexAdapter, { autoEnableIfConfigured: true });
  freeProviderRegistry.registerAdapter(githubRestAdapter, { autoEnableIfConfigured: true });
  freeProviderRegistry.registerAdapter(fredAdapter, { autoEnableIfConfigured: true });
  freeProviderRegistry.registerAdapter(gleifAdapter, { autoEnableIfConfigured: true });
  freeProviderRegistry.registerAdapter(hackerNewsAdapter, { autoEnableIfConfigured: true });
  freeProviderRegistry.registerAdapter(wikidataAdapter, { autoEnableIfConfigured: true });
  freeProviderRegistry.registerAdapter(frankfurterAdapter, { autoEnableIfConfigured: true });
  freeProviderRegistry.registerAdapter(waybackAdapter, { autoEnableIfConfigured: true });
  freeProviderRegistry.registerAdapter(blueskyAdapter, { autoEnableIfConfigured: true });
  freeProviderRegistry.registerAdapter(stackExchangeAdapter, { autoEnableIfConfigured: true });
  freeProviderRegistry.registerAdapter(imfAdapter, { autoEnableIfConfigured: true });
  freeProviderRegistry.registerAdapter(eurostatAdapter, { autoEnableIfConfigured: true });
  freeProviderRegistry.registerAdapter(oecdSdmxAdapter, { autoEnableIfConfigured: true });
  freeProviderRegistry.registerAdapter(usCensusAdapter, { autoEnableIfConfigured: true });
  freeProviderRegistry.registerAdapter(dataGovInAdapter, { autoEnableIfConfigured: true });
  freeProviderRegistry.registerAdapter(gdeltDocAdapter, { autoEnableIfConfigured: true });
  freeProviderRegistry.registerAdapter(arxivAdapter, { autoEnableIfConfigured: true });

  // Phase 3 Verified Free Public & Key-Optional P1 Providers
  freeProviderRegistry.registerAdapter(crossrefAdapter, { autoEnableIfConfigured: true });
  freeProviderRegistry.registerAdapter(npmRegistryAdapter, { autoEnableIfConfigured: true });
  freeProviderRegistry.registerAdapter(pypiJsonAdapter, { autoEnableIfConfigured: true });
  freeProviderRegistry.registerAdapter(wikimediaRestAdapter, { autoEnableIfConfigured: true });
  freeProviderRegistry.registerAdapter(usaSpendingAdapter, { autoEnableIfConfigured: true });
  freeProviderRegistry.registerAdapter(ukCompaniesHouseAdapter, { autoEnableIfConfigured: true });
  freeProviderRegistry.registerAdapter(patentsViewAdapter, { autoEnableIfConfigured: true });
}

initializeFreeProviders();
