/* Client entry of the showcase page: mounts every hero showcase and PAX Intelligence demo on the page. Both stay
   idle until used: the showcase measures and animates only after it first scrolls into view. */
import { mount } from './engine';
import { mountIntelligence } from './intelligence';

export function boot() {
  document.querySelectorAll<HTMLElement>('[data-showcase]').forEach(mount);
  document.querySelectorAll<HTMLElement>('[data-ai]').forEach(mountIntelligence);
}
