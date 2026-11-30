import { CevapSemasi, KlipSemasi } from "../../src/lib/klip-semasi";

export function isValidSiteClipFeed(data: unknown) {
  const response = CevapSemasi.safeParse(data);

  if (!response.success) {
    return {
      success: false,
      errors: response.error.issues,
    };
  }

  const results = response.data.klipler.map((clip) =>
    KlipSemasi.safeParse(clip),
  );

  const errors = results.flatMap((result, index) =>
    result.success
      ? []
      : result.error.issues.map((issue) => ({
          index,
          ...issue,
        })),
  );

  return {
    success: errors.length === 0,
    errors,
  };
}
