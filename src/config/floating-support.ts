/** Public contact targets supplied by the user for this deployment.
 * A phone-based Zalo URL is not an OA ID. Do not pass it to openChat(type=oa).
 * Public API configuration takes precedence when it supplies an OA target. */
export const floatingSupportContact = {
  zalo: { id: null, url: "https://zalo.me/0983154255" },
  hotline: { display: "098 636 6675", tel: "0986366675" },
} as const;
