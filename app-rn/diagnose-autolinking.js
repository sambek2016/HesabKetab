const fs = require('fs');

const { execFileSync } = require('child_process');

try {
  const output = execFileSync(
    'npx',
    ['expo-modules-autolinking', 'resolve', '--platform', 'android', '--json'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }
  );
  const data = JSON.parse(output);
  for (const [index, module] of (data.modules || []).entries()) {
    console.log(JSON.stringify({
      index,
      packageName: module.packageName,
      packageVersion: module.packageVersion,
      projects: (module.projects || []).map(project => ({
        name: project.name,
        publication: project.publication,
      })),
    }, null, 2));
  }
  fs.writeFileSync('/tmp/expo-autolinking.json', output);
} catch (error) {
  console.error('Expo Android autolinking diagnostic failed:', error.message);
  process.exitCode = 1;
}
