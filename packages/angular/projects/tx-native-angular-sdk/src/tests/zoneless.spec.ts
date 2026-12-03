import { ApplicationRef, Component, PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { tx } from '@transifex/native';
import { firstValueFrom } from 'rxjs';
import { filter } from 'rxjs/operators';

import { LanguagePickerComponent } from '../lib/language-picker.component';
import { TComponent } from '../lib/T.component';
import { UTComponent } from '../lib/UT.component';
import { TranslationService } from '../lib/translation.service';
import { provideZonelessForTests } from './provide-zoneless';

/**
 * Zoneless is the default for Angular 21+ apps. Nothing patches async APIs there,
 * so every SDK component has to schedule its own change detection when a
 * translation or locale changes.
 */
@Component({
  standalone: true,
  imports: [TComponent, UTComponent],
  template: `<T str="Home"></T><UT str="<b>Home</b>" [inline]="true"></UT>`,
})
class OnlyTHostComponent {}

@Component({
  standalone: true,
  imports: [LanguagePickerComponent],
  template: `<tx-language-picker></tx-language-picker>`,
})
class PickerHostComponent {}

describe('Zoneless change detection', () => {
  let service: TranslationService;
  let locale = 'en';
  let originalTxLocale: string;

  beforeEach(async () => {
    locale = 'en';
    originalTxLocale = tx.currentLocale;
    await TestBed.configureTestingModule({
      imports: [OnlyTHostComponent, PickerHostComponent],
      providers: [provideZonelessForTests()],
    }).compileComponents();

    service = TestBed.inject(TranslationService);
    spyOn(service, 'translate').and.callFake((str: string) => {
      if (locale !== 'fr') {
        return str;
      }
      return str.replace('Home', 'Accueil');
    });
    spyOn(tx, 'setCurrentLocale').and.callFake(async (code: string) => {
      locale = code;
    });
    spyOn(tx, 'fetchTranslations').and.resolveTo();
  });

  afterEach(() => {
    // `tx` is a process-wide singleton shared with the other specs.
    tx.currentLocale = originalTxLocale;
  });

  it('should repaint T and UT after setCurrentLocale', async () => {
    // setup
    const fixture = TestBed.createComponent(OnlyTHostComponent);
    await fixture.whenStable();
    expect(fixture.nativeElement.textContent).toContain('Home');

    // act
    await service.setCurrentLocale('fr');
    await fixture.whenStable();

    // assert
    expect(fixture.nativeElement.textContent).not.toContain('Home');
    expect(fixture.nativeElement.querySelector('T').textContent).toContain('Accueil');
    expect(fixture.nativeElement.querySelector('UT b').textContent).toBe('Accueil');
  });

  it('should repaint T after a tag fetch completes', async () => {
    // setup
    const fixture = TestBed.createComponent(OnlyTHostComponent);
    await fixture.whenStable();
    locale = 'fr';
    tx.currentLocale = 'fr';

    // act
    await service.fetchTranslations('home');
    await fixture.whenStable();

    // assert
    expect(fixture.nativeElement.querySelector('T').textContent).toContain('Accueil');
  });

  it('should render the language picker options once languages load', async () => {
    // setup
    spyOn(service, 'getLanguages').and.resolveTo([
      { code: 'en', name: 'English', localized_name: 'English', rtl: false },
      { code: 'fr', name: 'French', localized_name: 'Français', rtl: false },
    ]);

    // act
    const fixture = TestBed.createComponent(PickerHostComponent);
    await fixture.whenStable();

    // assert
    expect(fixture.nativeElement.querySelectorAll('option').length).toBe(2);
  });
});

describe('Zoneless language picker', () => {
  let service: TranslationService;
  let locale = 'en';

  beforeEach(async () => {
    locale = 'en';
    await TestBed.configureTestingModule({
      imports: [PickerHostComponent],
      providers: [provideZonelessForTests()],
    }).compileComponents();

    service = TestBed.inject(TranslationService);
    spyOn(service, 'getLanguages').and.resolveTo([
      { code: 'en', name: 'English', localized_name: 'English', rtl: false },
      { code: 'fr', name: 'French', localized_name: 'Français', rtl: false },
    ]);
    spyOn(service, 'getCurrentLocale').and.callFake(() => locale);
    spyOn(tx, 'setCurrentLocale').and.callFake(async (code: string) => {
      locale = code;
    });
  });

  it('should select the new locale when it changes outside the picker', async () => {
    // setup
    const fixture = TestBed.createComponent(PickerHostComponent);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('select').value).toBe('en');

    // act
    await service.setCurrentLocale('fr');
    await fixture.whenStable();

    // assert
    expect(fixture.nativeElement.querySelector('select').value).toBe('fr');
  });

  it('should stop following locale changes once destroyed', async () => {
    // setup
    const fixture = TestBed.createComponent(PickerHostComponent);
    await fixture.whenStable();
    const picker: LanguagePickerComponent = fixture.debugElement
      .query(By.directive(LanguagePickerComponent)).componentInstance;

    // act
    fixture.destroy();

    // assert
    expect(picker.localeChangedSubscription.closed).toBe(true);
  });
});

describe('TranslationService app stability', () => {
  let release: () => void;

  function setUp(platformId: string): { service: TranslationService; appRef: ApplicationRef } {
    TestBed.configureTestingModule({
      providers: [
        provideZonelessForTests(),
        { provide: PLATFORM_ID, useValue: platformId },
      ],
    });
    spyOn(tx, 'setCurrentLocale').and.callFake(
      () => new Promise<void>((resolve) => { release = resolve; }),
    );
    return { service: TestBed.inject(TranslationService), appRef: TestBed.inject(ApplicationRef) };
  }

  it('should keep the app unstable on the server until setCurrentLocale finishes', async () => {
    // setup
    const { service, appRef } = setUp('server');

    // act
    const pending = service.setCurrentLocale('fr');

    // assert
    expect(await firstValueFrom(appRef.isStable)).toBe(false);
    release();
    await pending;
    expect(await firstValueFrom(appRef.isStable.pipe(filter(Boolean)))).toBe(true);
  });

  it('should keep the app unstable on the server until getLanguages finishes', async () => {
    // setup
    const { service, appRef } = setUp('server');
    let resolveLanguages!: (value: []) => void;
    spyOn(tx, 'getLanguages').and.callFake(
      () => new Promise<[]>((resolve) => { resolveLanguages = resolve; }),
    );

    // act
    const pending = service.getLanguages();

    // assert
    expect(await firstValueFrom(appRef.isStable)).toBe(false);
    resolveLanguages([]);
    await pending;
    expect(await firstValueFrom(appRef.isStable.pipe(filter(Boolean)))).toBe(true);
  });

  it('should keep the app unstable on the server until fetchTranslations finishes', async () => {
    // setup
    const { service, appRef } = setUp('server');
    const originalLocale = tx.currentLocale;
    tx.currentLocale = 'fr';
    let finishFetch!: () => void;
    spyOn(tx, 'fetchTranslations').and.callFake(
      () => new Promise<void>((resolve) => { finishFetch = resolve; }),
    );

    // act
    const pending = service.fetchTranslations('home');

    // assert
    expect(await firstValueFrom(appRef.isStable)).toBe(false);
    finishFetch();
    await pending;
    expect(await firstValueFrom(appRef.isStable.pipe(filter(Boolean)))).toBe(true);
    tx.currentLocale = originalLocale;
  });

  it('should keep the app unstable on the server until a controlled instance is set up', async () => {
    // setup
    const { service, appRef } = setUp('server');
    let finishControl!: () => void;
    spyOn(tx, 'controllerOf').and.callFake(
      () => new Promise((resolve) => { finishControl = () => resolve(tx); }),
    );

    // act
    const pending = service.addInstance({ token: 'token-ssr', alias: 'alias-ssr', controlled: true });

    // assert
    expect(await firstValueFrom(appRef.isStable)).toBe(false);
    finishControl();
    expect(await pending).toBe(true);
    expect(await firstValueFrom(appRef.isStable.pipe(filter(Boolean)))).toBe(true);
  });

  it('should release the server task when the CDS call fails', async () => {
    // setup
    const { service, appRef } = setUp('server');
    spyOn(tx, 'getLanguages').and.rejectWith(new Error('CDS down'));

    // act
    await expectAsync(service.getLanguages()).toBeRejected();

    // assert
    expect(await firstValueFrom(appRef.isStable.pipe(filter(Boolean)))).toBe(true);
  });

  it('should not affect app stability in the browser', async () => {
    // setup
    const { service, appRef } = setUp('browser');

    // act
    const pending = service.setCurrentLocale('fr');

    // assert
    expect(await firstValueFrom(appRef.isStable)).toBe(true);
    release();
    await pending;
  });
});
