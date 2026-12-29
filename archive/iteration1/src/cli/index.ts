import { serve } from '../core/index.ts';

const usage = `usage: cove <command>

commands:
  serve    run the server and start every installed plugin`;

const command = process.argv[2];
switch (command) {
  case 'serve':
    await serve();
    break;
  case undefined:
  case 'help':
    console.log(usage);
    break;
  default:
    console.error(`unknown command "${command}"\n\n${usage}`);
    process.exitCode = 1;
}
