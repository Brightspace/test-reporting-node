import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import chaiUuid from 'chai-uuid';
import { expect, use } from 'chai';
import fs from 'node:fs';
import { latestReportVersion } from '../../src/helpers/schema.cjs';
import { ReportBuilder } from '../../src/helpers/report-builder.cjs';
import { Report } from '../../src/helpers/report.cjs';

const noopLogger = {
	info: () => { },
	warning: () => { },
	error: () => { },
	location: () => { }
};
const testContext = {
	github: {
		organization: 'TestOrganization',
		repository: 'test-repository',
		workflow: 'test-workflow.yml',
		runId: 12345,
		runAttempt: 1
	},
	git: {
		branch: 'test/branch',
		sha: '0000000000000000000000000000000000000000'
	}
};

use(chaiUuid);

const buildValidReport = (options = {}) => {
	const builderOptions = {
		reportWriter: () => { },
		...options
	};
	const builder = new ReportBuilder('mocha', noopLogger, builderOptions);

	builder.getSummary()
		.addContext()
		.setStarted(new Date().toISOString())
		.setDurationTotal(1000)
		.setStatus('passed');

	const detail = builder.getDetail('test-1');

	detail
		.setName('test suite > passing test')
		.setStatus('passed')
		.setStarted(new Date().toISOString())
		.setLocationFile('test/example.test.js')
		.addDuration(100)
		.setTimeout(5000);

	builder.finalize();

	return builder;
};

const configPathPredicate = (path) => typeof path === 'string' && path.includes('d2l-test-reporting.config');
const testConfig = JSON.stringify({
	type: 'unit',
	tool: 'Test Reporting'
});

describe('report builder', () => {
	beforeEach(() => {
		const originalReadFileSync = fs.readFileSync;

		mock.method(fs, 'readFileSync', (filePath, ...args) => {
			if (configPathPredicate(filePath)) {
				return testConfig;
			}

			return originalReadFileSync(filePath, ...args);
		});
	});

	afterEach(() => mock.reset());

	describe('constructor', () => {
		it('throws with both output options', () => {
			expect(() => new ReportBuilder('mocha', noopLogger, {
				reportPath: './report.json',
				reportWriter: () => { }
			})).to.throw('must supply only one of \'reportPath\' or \'reportWriter\'');
		});

		it('sets framework', () => {
			const builder = new ReportBuilder('playwright', noopLogger, { reportWriter: () => { } });

			expect(builder.getSummary().data.framework).to.eq('playwright');
		});

		it('sets operatingSystem', () => {
			const builder = new ReportBuilder('mocha', noopLogger, { reportWriter: () => { } });

			expect(builder.getSummary().data.operatingSystem).to.be.a('string');
			expect(builder.getSummary().data.operatingSystem).to.not.be.empty;
		});

		it('sets id', () => {
			const builder = new ReportBuilder('mocha', noopLogger, { reportWriter: () => { } });

			expect(builder.data.id).to.be.a.uuid('v4');
		});

		it('sets version to latest', () => {
			const builder = new ReportBuilder('mocha', noopLogger, { reportWriter: () => { } });

			expect(builder.data.version).to.eq(latestReportVersion);
		});

		it('sets requested v4 version', () => {
			const builder = new ReportBuilder('mocha', noopLogger, {
				reportVersion: 4,
				reportWriter: () => { }
			});

			expect(builder.data.version).to.eq(4);
			expect(builder.getVersion()).to.eq(4);
		});

		it('rejects unsupported version', () => {
			expect(() => new ReportBuilder('mocha', noopLogger, {
				reportVersion: 2,
				reportWriter: () => { }
			})).to.throw("Unsupported report version '2'");
		});

		it('produces loadable report', () => {
			const builder = buildValidReport();

			mock.method(fs, 'readFileSync', () => JSON.stringify(builder));

			const report = new Report('./test-report.json', { context: testContext });

			expect(report.getVersion()).to.eq(latestReportVersion);
		});

		it('validates otherwise identical v4 details with distinct test IDs', () => {
			const builder = buildValidReport({ reportVersion: 4 });
			const detail = builder.getDetail('test-1');
			const duplicate = builder.getDetail('test-2');

			detail.setTestId('test-id-1');
			Object.assign(duplicate.data, detail.data, { testId: 'test-id-2' });
			mock.method(fs, 'readFileSync', () => JSON.stringify(builder));

			const report = new Report('./test-report.json', { context: testContext });

			expect(report.getVersion()).to.eq(4);
			expect(report.toJSON().details).to.have.length(2);
		});

		it('sets codeowners on details', () => {
			const builder = buildValidReport();
			const json = builder.toJSON();

			expect(json.details[0]).to.have.nested.property('github.codeowners');
			expect(json.details[0].github.codeowners).to.be.an('array').that.is.not.empty;
		});
	});

	describe('accessors', () => {
		describe('summary', () => {
			it('same instance', () => {
				const builder = new ReportBuilder('mocha', noopLogger, { reportWriter: () => { } });

				expect(builder.getSummary()).to.equal(builder.getSummary());
			});
		});

		describe('detail', () => {
			it('same instance per id', () => {
				const builder = new ReportBuilder('mocha', noopLogger, { reportWriter: () => { } });

				const detail1 = builder.getDetail('test-1');
				const detail2 = builder.getDetail('test-1');

				expect(detail1).to.equal(detail2);
			});

			it('different instance per id', () => {
				const builder = new ReportBuilder('mocha', noopLogger, { reportWriter: () => { } });

				const detail1 = builder.getDetail('test-1');
				const detail2 = builder.getDetail('test-2');

				expect(detail1).to.not.equal(detail2);
			});
		});
	});

	describe('summary', () => {
		let summary;

		beforeEach(() => {
			const builder = new ReportBuilder('mocha', noopLogger, { reportWriter: () => { } });

			summary = builder.getSummary();
		});

		it('returns builder', () => {
			expect(summary).to.be.an('object');
			expect(summary.data).to.have.property('framework', 'mocha');
		});

		it('sets started', () => {
			const started = new Date().toISOString();

			summary.setStarted(started);

			expect(summary.data.started).to.eq(started);
		});

		it('sets duration total', () => {
			summary.setDurationTotal(5000);

			expect(summary.data.duration.total).to.eq(5000);
		});

		it('chainable', () => {
			const result = summary
				.setStarted(new Date().toISOString())
				.setDurationTotal(1000)
				.setStatus('passed');

			expect(result).to.equal(summary);
		});

		it('don\'t override by default', () => {
			summary.setStatus('passed');
			summary.setStatus('failed');

			expect(summary.data.status).to.eq('passed');
		});

		it('override with option', () => {
			summary.setStatus('passed');
			summary.setStatus('failed', { override: true });

			expect(summary.data.status).to.eq('failed');
		});

		describe('status', () => {
			it('sets status', () => {
				summary.setStatus('failed');

				expect(summary.data.status).to.eq('failed');
			});

			it('sets passed', () => {
				summary.setPassed();

				expect(summary.data.status).to.eq('passed');
			});

			it('sets failed', () => {
				summary.setFailed();

				expect(summary.data.status).to.eq('failed');
			});
		});

		describe('count', () => {
			it('sets passed', () => {
				summary.setCountPassed(5);

				expect(summary.data.count.passed).to.eq(5);
			});

			it('sets failed', () => {
				summary.setCountFailed(2);

				expect(summary.data.count.failed).to.eq(2);
			});

			it('sets skipped', () => {
				summary.setCountSkipped(3);

				expect(summary.data.count.skipped).to.eq(3);
			});

			it('sets flaky', () => {
				summary.setCountFlaky(1);

				expect(summary.data.count.flaky).to.eq(1);
			});
		});
	});

	describe('detail', () => {
		let detail;

		beforeEach(() => {
			const builder = new ReportBuilder('mocha', noopLogger, { reportWriter: () => { } });

			detail = builder.getDetail('test-1');
		});

		it('sets name', () => {
			detail.setName('my test');

			expect(detail.data.name).to.eq('my test');
		});

		it('rejects test ID for v3', () => {
			expect(() => detail.setTestId('test-id')).to.throw('testId requires report version 4');
		});

		it('sets test ID for v4', () => {
			const builder = new ReportBuilder('mocha', noopLogger, {
				reportVersion: 4,
				reportWriter: () => { }
			});
			const v4Detail = builder.getDetail('test-1');

			v4Detail.setTestId('test-id');

			expect(v4Detail.data.testId).to.eq('test-id');
		});

		it('sets started', () => {
			const started = new Date().toISOString();

			detail.setStarted(started);

			expect(detail.data.started).to.eq(started);
		});

		it('sets browser', () => {
			detail.setBrowser('chromium');

			expect(detail.data.browser).to.eq('chromium');
		});

		it('chainable', () => {
			const result = detail
				.setName('test')
				.setStatus('passed')
				.setStarted(new Date().toISOString())
				.setLocationFile('test/example.test.js')
				.addDuration(100)
				.setTimeout(5000);

			expect(result).to.equal(detail);
		});

		it('don\'t override by default', () => {
			detail.setName('original');
			detail.setName('updated');

			expect(detail.data.name).to.eq('original');
		});

		it('override with option', () => {
			detail.setName('original');
			detail.setName('updated', { override: true });

			expect(detail.data.name).to.eq('updated');
		});

		describe('status', () => {
			it('sets status', () => {
				detail.setStatus('failed');

				expect(detail.data.status).to.eq('failed');
			});

			it('sets passed', () => {
				detail.setPassed();

				expect(detail.data.status).to.eq('passed');
			});

			it('sets skipped', () => {
				detail.setSkipped();

				expect(detail.data.status).to.eq('skipped');
			});

			it('sets failed', () => {
				detail.setFailed();

				expect(detail.data.status).to.eq('failed');
			});
		});

		describe('location', () => {
			it('sets file', () => {
				detail.setLocationFile('test/example.test.js');

				expect(detail.data.location.file).to.be.a('string');
				expect(detail.data.location.file).to.include('example.test.js');
			});

			it('sets line', () => {
				detail.setLocationFile('test/example.test.js');
				detail.setLocationLine(42);

				expect(detail.data.location.line).to.eq(42);
			});

			it('sets column', () => {
				detail.setLocationFile('test/example.test.js');
				detail.setLocationColumn(10);

				expect(detail.data.location.column).to.eq(10);
			});
		});

		describe('timeout', () => {
			it('sets timeout', () => {
				detail.setTimeout(10000);

				expect(detail.data.configuration.timeout).to.eq(10000);
			});

			it('don\'t override by default', () => {
				detail.setTimeout(5000);
				detail.setTimeout(10000);

				expect(detail.data.configuration.timeout).to.eq(5000);
			});

			it('override with option', () => {
				detail.setTimeout(5000);
				detail.setTimeout(10000, { override: true });

				expect(detail.data.configuration.timeout).to.eq(10000);
			});
		});

		describe('duration', () => {
			it('accumulates total', () => {
				detail.addDuration(100);
				detail.addDuration(200);

				expect(detail.data.duration.total).to.eq(300);
			});

			it('final is last added', () => {
				detail.addDuration(100);
				detail.addDuration(200);

				expect(detail.data.duration.final).to.eq(200);
			});

			it('sets total', () => {
				detail.setDurationTotal(500);

				expect(detail.data.duration.total).to.eq(500);
			});

			it('sets final', () => {
				detail.setDurationFinal(250);

				expect(detail.data.duration.final).to.eq(250);
			});
		});

		describe('retries', () => {
			it('initializes to zero', () => {
				expect(detail.data.retries).to.eq(0);
			});

			it('increments', () => {
				detail.incrementRetries();
				detail.incrementRetries();

				expect(detail.data.retries).to.eq(2);
			});

			it('accumulates', () => {
				detail.addRetries(3);
				detail.addRetries(2);

				expect(detail.data.retries).to.eq(5);
			});
		});
	});

	describe('finalize', () => {
		it('counts passed', () => {
			const builder = new ReportBuilder('mocha', noopLogger, { reportWriter: () => { } });

			builder.getSummary().setStarted(new Date().toISOString()).setDurationTotal(0).setStatus('passed');
			builder.getDetail('t1').setName('test').setStatus('passed').setStarted(new Date().toISOString()).setLocationFile('t.js').addDuration(0).setTimeout(0);
			builder.finalize();

			expect(builder.getSummary().data.count.passed).to.eq(1);
			expect(builder.getSummary().data.count.flaky).to.eq(0);
		});

		it('counts flaky', () => {
			const builder = new ReportBuilder('mocha', noopLogger, { reportWriter: () => { } });

			builder.getSummary().setStarted(new Date().toISOString()).setDurationTotal(0).setStatus('passed');
			const detail = builder.getDetail('t1');

			detail.setName('test').setStatus('passed').setStarted(new Date().toISOString()).setLocationFile('t.js').addDuration(0).setTimeout(0);
			detail.incrementRetries();
			builder.finalize();

			expect(builder.getSummary().data.count.flaky).to.eq(1);
			expect(builder.getSummary().data.count.passed).to.eq(0);
		});

		it('counts skipped', () => {
			const builder = new ReportBuilder('mocha', noopLogger, { reportWriter: () => { } });

			builder.getSummary().setStarted(new Date().toISOString()).setDurationTotal(0).setStatus('passed');
			builder.getDetail('t1').setName('test').setStatus('skipped').setStarted(new Date().toISOString()).setLocationFile('t.js').addDuration(0).setTimeout(0);
			builder.finalize();

			expect(builder.getSummary().data.count.skipped).to.eq(1);
		});

		it('counts failed', () => {
			const builder = new ReportBuilder('mocha', noopLogger, { reportWriter: () => { } });

			builder.getSummary().setStarted(new Date().toISOString()).setDurationTotal(0).setStatus('failed');
			builder.getDetail('t1').setName('test').setStatus('failed').setStarted(new Date().toISOString()).setLocationFile('t.js').addDuration(0).setTimeout(0);
			builder.finalize();

			expect(builder.getSummary().data.count.failed).to.eq(1);
		});

		it('zero without details', () => {
			const builder = new ReportBuilder('mocha', noopLogger, { reportWriter: () => { } });

			builder.getSummary().setStarted(new Date().toISOString()).setDurationTotal(0).setStatus('passed');
			builder.finalize();

			expect(builder.getSummary().data.count.passed).to.eq(0);
			expect(builder.getSummary().data.count.failed).to.eq(0);
			expect(builder.getSummary().data.count.skipped).to.eq(0);
			expect(builder.getSummary().data.count.flaky).to.eq(0);
		});

		it('counts mixed', () => {
			const builder = new ReportBuilder('mocha', noopLogger, { reportWriter: () => { } });
			const started = new Date().toISOString();

			builder.getSummary().setStarted(started).setDurationTotal(0).setStatus('failed');

			builder.getDetail('t1').setName('pass').setStatus('passed').setStarted(started).setLocationFile('t.js').addDuration(0).setTimeout(0);
			builder.getDetail('t2').setName('fail').setStatus('failed').setStarted(started).setLocationFile('t.js').addDuration(0).setTimeout(0);
			builder.getDetail('t3').setName('skip').setStatus('skipped').setStarted(started).setLocationFile('t.js').addDuration(0).setTimeout(0);

			const flaky = builder.getDetail('t4');

			flaky.setName('flaky').setStatus('passed').setStarted(started).setLocationFile('t.js').addDuration(0).setTimeout(0);
			flaky.addRetries(2);

			builder.finalize();

			expect(builder.getSummary().data.count.passed).to.eq(1);
			expect(builder.getSummary().data.count.failed).to.eq(1);
			expect(builder.getSummary().data.count.skipped).to.eq(1);
			expect(builder.getSummary().data.count.flaky).to.eq(1);
		});

		describe('missing config warnings', () => {
			it('does not warn when type and tool are configured', () => {
				const warningSpy = mock.fn();
				const logger = { ...noopLogger, warning: warningSpy };
				const builder = new ReportBuilder('mocha', logger, { reportWriter: () => { } });

				builder.getSummary().setStarted(new Date().toISOString()).setDurationTotal(0).setStatus('passed');
				builder.getDetail('t1').setName('test').setStatus('passed').setStarted(new Date().toISOString()).setLocationFile('t.js').addDuration(0).setTimeout(0);
				builder.finalize();

				expect(warningSpy.mock.callCount()).to.eq(0);
			});

			it('summarizes missing type and tool grouped by file', () => {
				mock.method(fs, 'readFileSync', () => JSON.stringify({
					overrides: [{ pattern: '**/nonexistent/**', type: 'unused', tool: 'unused' }]
				}));

				const warningSpy = mock.fn();
				const logger = { ...noopLogger, warning: warningSpy };
				const builder = new ReportBuilder('mocha', logger, { reportWriter: () => { } });
				const started = new Date().toISOString();

				builder.getSummary().setStarted(started).setDurationTotal(0).setStatus('passed');
				builder.getDetail('t1').setName('test one').setStatus('passed').setStarted(started).setLocationFile('a.js').addDuration(0).setTimeout(0);
				builder.getDetail('t2').setName('test two').setStatus('passed').setStarted(started).setLocationFile('a.js').addDuration(0).setTimeout(0);
				builder.getDetail('t3').setName('test three').setStatus('passed').setStarted(started).setLocationFile('b.js').addDuration(0).setTimeout(0);
				builder.finalize();

				const messages = warningSpy.mock.calls.map(call => call.arguments[0]);

				expect(messages[0]).to.eq('3 tests missing taxonomy fields: type (3), tool (3).');
				expect(messages[1]).to.eq('Affected files: 2:');
				expect(messages[2]).to.eq('- a.js (2 tests)');
				expect(messages[3]).to.eq('- b.js (1 test)');
				expect(messages[4]).to.include('Check');
				expect(messages[4]).to.include('to configure missing taxonomy fields.');
			});

			it('caps the file list and reports omitted files beyond the limit', () => {
				mock.method(fs, 'readFileSync', () => JSON.stringify({ tool: 'Test Reporting' }));

				const warningSpy = mock.fn();
				const logger = { ...noopLogger, warning: warningSpy };
				const builder = new ReportBuilder('mocha', logger, { reportWriter: () => { } });
				const started = new Date().toISOString();

				builder.getSummary().setStarted(started).setDurationTotal(0).setStatus('passed');

				for (let i = 0; i < 12; i++) {
					builder.getDetail(`t${i}`).setName('test').setStatus('passed').setStarted(started).setLocationFile(`file${i}.js`).addDuration(0).setTimeout(0);
				}

				builder.finalize();

				const messages = warningSpy.mock.calls.map(call => call.arguments[0]);

				expect(messages[1]).to.eq('Affected files: 12. First 10:');
				expect(messages).to.have.lengthOf(14);
				expect(messages[12]).to.eq('2 additional files omitted.');
			});
		});
	});

	describe('output', () => {
		describe('toJSON', () => {
			let json;

			beforeEach(() => {
				json = buildValidReport().toJSON();
			});

			it('plain objects', () => {
				expect(json).to.have.property('id').that.is.a('string');
				expect(json).to.have.property('version').that.is.a('number');
				expect(json).to.have.property('summary').that.is.an('object');
				expect(json).to.have.property('details').that.is.an('array');
				expect(json.details).to.have.lengthOf(1);
			});

			it('no summary internals', () => {
				expect(json.summary).to.have.property('framework');
				expect(json.summary).to.have.property('status');
				expect(json.summary).to.not.have.property('_data');
				expect(json.summary).to.not.have.property('_logger');
			});

			it('no detail internals', () => {
				expect(json.details[0]).to.have.property('name');
				expect(json.details[0]).to.have.property('status');
				expect(json.details[0]).to.not.have.property('_data');
				expect(json.details[0]).to.not.have.property('_reportConfiguration');
			});
		});

		describe('save', () => {
			it('writes valid JSON', () => {
				const spy = mock.fn();
				const builder = buildValidReport({ reportWriter: spy });

				builder.save();

				expect(spy.mock.callCount()).to.eq(1);

				const reportData = spy.mock.calls[0].arguments[0];
				expect(() => JSON.parse(reportData)).to.not.throw();
			});

			it('logs error on failure', () => {
				const errorSpy = mock.fn();
				const logger = { ...noopLogger, error: errorSpy };
				const builder = new ReportBuilder('mocha', logger, {
					reportWriter: () => { throw new Error('write failed'); }
				});

				builder.getSummary().setStarted(new Date().toISOString()).setDurationTotal(0).setStatus('passed');
				builder.finalize();
				builder.save();

				expect(errorSpy.mock.callCount()).to.eq(1);
				expect(errorSpy.mock.calls[0].arguments[0]).to.include('Failed to generate');
			});
		});
	});

	describe('taxonomy', () => {
		it('applies defaults to a detail without a location', () => {
			const builder = new ReportBuilder('mocha', noopLogger, { reportWriter: () => { } });
			const detail = builder.getDetail('test');

			builder.finalize();

			expect(detail.data.taxonomy).to.deep.equal({ type: 'unit', tool: 'Test Reporting' });
		});

		it('does not override file taxonomy with defaults', () => {
			const builder = new ReportBuilder('mocha', noopLogger, { reportWriter: () => { } });
			const detail = builder.getDetail('test');

			detail.setLocationFile('test/example.test.js');
			builder.finalize();

			expect(detail.data.taxonomy).to.deep.equal({ type: 'unit', tool: 'Test Reporting' });
		});

		it('applies available default taxonomy fields', () => {
			mock.method(fs, 'readFileSync', () => JSON.stringify({ type: 'unit' }));

			const builder = new ReportBuilder('mocha', noopLogger, {
				reportConfigurationPath: './d2l-test-reporting.config.json',
				reportWriter: () => { }
			});
			const detail = builder.getDetail('test');

			builder.finalize();

			expect(detail.data.taxonomy).to.deep.equal({ type: 'unit' });
		});

		it('applies a tool-only default', () => {
			mock.method(fs, 'readFileSync', () => JSON.stringify({ tool: 'Test Reporting' }));

			const builder = new ReportBuilder('mocha', noopLogger, {
				reportConfigurationPath: './d2l-test-reporting.config.json',
				reportWriter: () => { }
			});
			const detail = builder.getDetail('test');

			builder.finalize();

			expect(detail.data.taxonomy).to.deep.equal({ tool: 'Test Reporting' });
		});

		it('preserves existing taxonomy fields', () => {
			const builder = new ReportBuilder('mocha', noopLogger, { reportWriter: () => { } });
			const detail = builder.getDetail('test');

			detail.data.taxonomy = { type: 'custom', tool: 'custom' };
			builder.finalize();

			expect(detail.data.taxonomy).to.deep.equal({
				type: 'custom',
				tool: 'custom'
			});
		});

		it('does not create taxonomy without defaults', () => {
			mock.method(fs, 'readFileSync', () => JSON.stringify({
				overrides: [{ pattern: '**', type: 'unit', tool: 'Test Reporting' }]
			}));

			const builder = new ReportBuilder('mocha', noopLogger, {
				reportConfigurationPath: './d2l-test-reporting.config.json',
				reportWriter: () => { }
			});
			const detail = builder.getDetail('test');

			builder.finalize();

			expect(detail.data).to.not.have.property('taxonomy');
		});
	});

	describe('ignore', () => {
		it('false without config', () => {
			const builder = new ReportBuilder('mocha', noopLogger, { reportWriter: () => { } });

			expect(builder.ignoreFilePath('test/example.test.js')).to.be.false;
		});

		it('true when matching', () => {
			const config = JSON.stringify({
				type: 'integration',
				tool: 'test',
				ignorePatterns: ['**/ignored/**']
			});

			mock.method(fs, 'readFileSync', () => config);

			const builder = new ReportBuilder('mocha', noopLogger, {
				reportWriter: () => { },
				reportConfigurationPath: './d2l-test-reporting.config.json'
			});

			expect(builder.ignoreFilePath('test/ignored/example.test.js')).to.be.true;
		});

		it('false when not matching', () => {
			const config = JSON.stringify({
				type: 'integration',
				tool: 'test',
				ignorePatterns: ['**/ignored/**']
			});

			mock.method(fs, 'readFileSync', () => config);

			const builder = new ReportBuilder('mocha', noopLogger, {
				reportWriter: () => { },
				reportConfigurationPath: './d2l-test-reporting.config.json'
			});

			expect(builder.ignoreFilePath('test/example.test.js')).to.be.false;
		});
	});
});
