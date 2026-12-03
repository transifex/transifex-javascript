import * as angularCore from '@angular/core';
import { EnvironmentProviders } from '@angular/core';

/**
 * Zoneless change detection for specs, on every Angular version the SDK supports.
 *
 * Angular 19 exports `provideExperimentalZonelessChangeDetection`; Angular 20+ renamed it to
 * `provideZonelessChangeDetection`. The names are looked up at runtime (not imported), so the
 * specs compile against either version (CI runs them on Angular 19-22).
 */
const PROVIDER_NAMES = ['provideZonelessChangeDetection', 'provideExperimentalZonelessChangeDetection'];

export function provideZonelessForTests(): EnvironmentProviders {
  const core = angularCore as unknown as Record<string, (() => EnvironmentProviders) | undefined>;
  for (const name of PROVIDER_NAMES) {
    const provide = core[name];
    if (typeof provide === 'function') {
      return provide();
    }
  }
  throw new Error('@angular/core exports no zoneless change detection provider');
}
