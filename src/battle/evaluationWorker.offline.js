import EvaluationWorker from './buildEvaluation.worker.js?worker&inline';

export function createEvaluationWorker() {
    return new EvaluationWorker();
}
