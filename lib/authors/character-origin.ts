/**
 * Where the pictures of manga characters are: AniList's own image server. The site never copies them: the browser loads each
 * picture straight from there, as AniList's pages do, and the page says where it comes from and links to the character's
 * AniList page. Kept apart from characters.ts so the security headers can use it without pulling in the data.
 */
export const CHARACTER_IMAGE_ORIGIN = "https://s4.anilist.co";
