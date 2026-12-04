export function isStudioQuiet() {
  const { studioQuietUntil } = document.documentElement.dataset;
  return document.documentElement.hasAttribute('data-studio') && Number(studioQuietUntil) > Date.now();
}
