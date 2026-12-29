import { MAX_EVALUATION_WORKERS } from './buildEvaluation';
import { createEvaluationWorker } from './evaluationWorker';

const WORKER_IDLE_TIMEOUT_MS = 30_000;

export function runEvaluation(plan, { workerCount, signal, onProgress, keepPartial = false }) {
    return new Promise((resolve, reject) => {
        if (!Number.isInteger(workerCount) || workerCount < 1 || workerCount > MAX_EVALUATION_WORKERS) {
            reject(new Error(`Worker 数量须为 1 至 ${MAX_EVALUATION_WORKERS}`));
            return;
        }
        const workers = new Map();
        const activeCount = Math.min(workerCount, plan.jobCount);
        const checkpoints = keepPartial && !!plan.partialReport;
        let finished = false;
        let nextJob = 0;
        let completedJobs = 0;
        let completed = 0;
        const cleanup = () => {
            finished = true;
            for (const [worker, task] of workers) {
                clearTimeout(task.timer);
                worker.terminate();
            }
            signal.removeEventListener('abort', abort);
        };
        const fail = error => {
            if (finished) return;
            cleanup();
            reject(error);
        };
        const stop = error => {
            if (finished) return;
            if (!checkpoints || signal.reason === 'discard') return fail(error);
            cleanup();
            try {
                const snapshots = [...workers.values()].filter(task => task.snapshot);
                const result = completed ? plan.partialReport(snapshots) : {};
                resolve({ ...result, interruption: { reason: error.message, completed, total: plan.total } });
            } catch (failure) {
                reject(failure);
            }
        };
        const abort = () => stop(new DOMException('已手动中止', 'AbortError'));
        if (signal.aborted) {
            fail(new DOMException('已取消模拟', 'AbortError'));
            return;
        }
        signal.addEventListener('abort', abort, { once: true });
        const watchProgress = task => {
            clearTimeout(task.timer);
            task.timer = setTimeout(() => {
                const name = plan.describeJob?.(task.index) || `第 ${task.index + 1} 批战斗`;
                stop(new Error(`「${name}」连续 30 秒没有完成新的战斗，本次模拟已停止。`));
            }, WORKER_IDLE_TIMEOUT_MS);
        };
        const dispatch = (worker, task) => {
            if (nextJob >= plan.jobCount) return;
            task.index = nextJob++;
            task.count = 0;
            task.snapshot = null;
            watchProgress(task);
            worker.postMessage({ ...plan.job(task.index), checkpoints });
        };

        try {
            onProgress(completed, plan.total, activeCount);
            for (let i = 0; !finished && i < activeCount; i++) {
                const worker = createEvaluationWorker();
                const task = {};
                workers.set(worker, task);
                worker.onmessage = ({ data }) => {
                    if (finished) return;
                    try {
                        if (data.error) return stop(new Error(data.error));
                        if (data.index !== task.index) throw new Error('评测线程返回了不匹配的批次');
                        completed += data.advanced;
                        task.count += data.advanced;
                        if (data.row) {
                            clearTimeout(task.timer);
                            task.snapshot = null;
                            plan.record(data.index, data.row);
                            completedJobs++;
                        } else {
                            task.snapshot = data.snapshot;
                            watchProgress(task);
                        }
                        onProgress(completed, plan.total, activeCount);
                        if (finished || !data.row) return;
                        if (completedJobs === plan.jobCount) {
                            const report = plan.report();
                            cleanup();
                            resolve(report);
                        } else {
                            dispatch(worker, task);
                        }
                    } catch (error) {
                        fail(error);
                    }
                };
                worker.onerror = event => stop(new Error(event.message || '无法运行评测线程'));
                worker.onmessageerror = () => stop(new Error('无法读取评测线程的结果'));
                dispatch(worker, task);
            }
        } catch (error) {
            fail(error);
        }
    });
}
