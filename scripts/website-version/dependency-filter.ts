const TEST_ONLY_PACKAGE =
  /^(?:vitest|@vitest\/|@testing-library\/|jsdom$|playwright$|@playwright\/|@vitejs\/|axe-core$|@axe-core\/|storybook$|@storybook\/|eslint$|eslint-.*$|prettier$|typescript-eslint$|@zoblocks\/(?:test|testing|vitest|jest|playwright)(?:[-/]|$))/;

export function isTestOnlyPackage(name: string): boolean {
  return TEST_ONLY_PACKAGE.test(name);
}
