import { FIFA_EDITION_DISCOVERY_KEY } from "./fifaEditionDiscovery";
import { FIFA_CALENDARS_KEY } from "./fifaOfficialCalendar";
import { FIFA_U17_FIXTURES_KEY } from "./fifaU17Fixtures";
import { UEFA_DRAW_SNAPSHOTS_KEY } from "./internationalDrawWatch";
import { UEFA_CALENDARS_KEY } from "./uefaOfficialCalendar";
import { UEFA_EURO_2028_PROVISIONAL_KEY } from "./uefaProvisionalDraw";

// Clés de réglages lues par chaque affichage officiel. À compléter si une
// fonction de lecture en utilise une nouvelle (tests/publicSettingsKeys.test.js).
export const FIFA_PROGRAM_KEYS = [FIFA_EDITION_DISCOVERY_KEY, FIFA_CALENDARS_KEY];
export const UEFA_DRAW_KEYS = ["football_uefa_edition_discovery", UEFA_DRAW_SNAPSHOTS_KEY, UEFA_CALENDARS_KEY, UEFA_EURO_2028_PROVISIONAL_KEY];
export const OFFICIAL_FIXTURE_KEYS = [...FIFA_PROGRAM_KEYS, ...UEFA_DRAW_KEYS, FIFA_U17_FIXTURES_KEY];
