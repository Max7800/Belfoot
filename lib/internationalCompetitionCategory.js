// Les compétitions internationales de qualification peuvent venir de plusieurs
// fournisseurs et porter un nom français ou anglais.
export function isInternationalQualification(competition = {}) {
  const values = [competition.name, competition.slug, competition.ext?.providerName, competition.ext?.type];
  return values.some((value) => /(?:^|[^a-z])qualif(?:ication|ications|ying|iers|ier)?(?:[^a-z]|$)/i.test(String(value || "")));
}
