import { t } from '@transifex/native';

// `@T` on `accessor` fields: the form the Angular SDK README recommends when
// useDefineForClassFields is true (Angular CLI 18.1+ projects).
class AccessorComponent {
  @T('Accessor title', { _key: 'text.accessor_title' })
  accessor title!: string;

  @T('Accessor subtitle') accessor subtitle!: string;

  @T('Static accessor') static accessor label: string;

  @T('Plain field') plain!: string;

  text = t('Text next to accessors');
}

// `accessor` as an ordinary name has always been valid and must still parse.
class AccessorAsName {
  accessor = 'property named accessor';

  accessorCount = 0;

  getAccessor() {
    return this.accessor;
  }
}

class AccessorMethod {
  accessor() {
    return t('Method named accessor');
  }
}

class AccessorWithNewline {
  accessor
  other = 1;
}

const accessor = new AccessorAsName();
export { AccessorComponent, AccessorMethod, AccessorWithNewline, accessor };
