# Merge Reports

Use `mergeReports` to combine JSON reports produced by parallel test workers
into one report.

```js
import { mergeReports } from 'd2l-test-reporting/helpers/merge-reports.js';

mergeReports(
  './d2l-test-report-worker-*.json',
  './d2l-test-report.json'
);
```

## Inputs

* `pattern`: Glob pattern for the worker report JSON files.
* `outputPath`: Path for the merged report JSON file.

Relative paths are resolved from the current working directory. The output
directory must already exist.

## How It Works

The first valid report supplies the top-level properties. The merged report
contains all details and sums `passed`, `failed`, `skipped`, `flaky`, and
total duration across reports. It uses the earliest `started` timestamp and
sets `status` to `failed`, `passed`, or `skipped` based on the merged counts.

Relative detail locations are rebased from each worker report's directory to
the output directory. Absolute locations and details without a location are
unchanged.

After writing the merged report, the helper deletes every file matched by
`pattern`. Use a pattern that matches only worker reports, since it may include
files that could not be read or parsed. Cleanup failures are logged but do not
prevent the merged report from being returned.

Unreadable or malformed report files are skipped. The helper returns `null`
when no files match, no valid reports remain, a JSON file is `null`, or writing
the output fails. After success, it returns the merged report object.
