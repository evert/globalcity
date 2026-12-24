// Runs before every test file (vitest.config.ts setupFiles): the shared constants take the fixture world's size (as
// the servers do, from its base.json), and whatever clients a file leaves open are closed after it.
import { afterAll, inject } from 'vitest';
import { configureWorld } from '@globalcity/shared';
import { closeAll } from './client.ts';
import { FIXTURE_H, FIXTURE_W } from './fixture.ts';
import { config } from '../../src/config.ts';

// (os.tmpdir() for the tests: in the run's own folder, gone with it)
process.env.TMPDIR = inject('tmp');
configureWorld(FIXTURE_W, FIXTURE_H);
// (the tests' own Launches and MoonBases too: no countdown on the pad unless a test asks for one)
config.countdownMs = 0;
// (nor steel or fuel for the rocket)
config.launchSteel = 0;
config.launchFuel = false;
afterAll(closeAll);
