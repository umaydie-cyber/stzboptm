export function createEvaluationWorker() {
    return new Worker(new URL('./buildEvaluation.worker.js', import.meta.url), { type: 'module' });
}
