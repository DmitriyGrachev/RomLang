/** @returns {import('vite').Plugin} */
export function serverCatalogGuard() {
  return {
    name: 'server-catalog-guard',
    enforce: 'pre',
    apply: 'build',
    applyToEnvironment: environment => environment.name === 'client',
    transform(_code, id) {
      if (/(?:^|[/\\])(?:server-catalog\.ts|grading-catalog\.json)(?:[?#]|$)/.test(id)) {
        this.error(`Server grading catalog must stay out of the client bundle: ${id}`);
      }
    },
  };
}
