import {
  defineRefreshLayoutTests,
  defineRefreshListTests,
  defineRefreshRaceTests,
  defineRefreshScrollTests,
  defineRefreshTests,
} from "./refreshSuite.ts";

defineRefreshTests();
defineRefreshScrollTests();
defineRefreshListTests();
defineRefreshRaceTests();
defineRefreshLayoutTests();
