// Natural-language queries that deliberately avoid the identifiers in the target files.
// The keyword-style ground truth in ground-truth.ts is answerable by BM25 alone
// (lexical MRR = 1.0), so it cannot show whether an embedding model adds anything.
// These describe intent in other words, which is where embeddings should earn their place.
import { GroundTruth } from './ground-truth';

export const PARAPHRASE_GT: GroundTruth[] = [
  { id: 'p-login-check', query: "check that a person's secret phrase is correct when they sign in",
    relevant: ['UserService.js', 'user-service.js'], description: 'password verification' },
  { id: 'p-reject-bad-agreement', query: 'stop a malformed agreement from being accepted',
    relevant: ['contract-validator.js'], description: 'contract validation' },
  { id: 'p-handler-per-kind', query: 'pick the right handler depending on what kind of legal agreement it is',
    relevant: ['ProcessorFactory.js'], description: 'factory' },
  { id: 'p-god-class', query: 'one enormous class that handles every concern of the web layer',
    relevant: ['MegaController.js'], description: 'god class' },
  { id: 'p-bloated-interface', query: 'contract that forces implementers to provide far too many unrelated operations',
    relevant: ['IServiceProvider.js'], description: 'fat interface' },
  { id: 'p-parties-contact', query: 'make sure the people named in a deal and their contact address look valid',
    relevant: ['contract-validator.js'], description: 'validator' },
];

export const PARAPHRASE_MULTILANG_GT: GroundTruth[] = [
  { id: 'p-block-unauthorised', query: 'turn away callers who are not permitted to reach a protected route',
    relevant: ['jwt-middleware.ts', 'auth_decorator.py'], description: 'authorization guard' },
  { id: 'p-generic-persistence', query: 'reusable class for loading and storing database records of any entity type',
    relevant: ['user-repository.ts', 'async_repository.py'], description: 'repository' },
  { id: 'p-decoupled-notify', query: 'let separate parts of the app react to happenings without knowing about each other',
    relevant: ['event-bus.ts'], description: 'pub/sub' },
  { id: 'p-well-formed-input', query: 'verify submitted form data has a properly shaped mail address',
    relevant: ['user_schema.py'], description: 'schema validation' },
  { id: 'p-bounded-concurrency', query: 'run many jobs at once but never more than a fixed number at a time',
    relevant: ['worker_pool.go'], description: 'worker pool' },
  { id: 'p-serve-json', query: 'answer incoming network calls with structured responses',
    relevant: ['http_handler.go'], description: 'http handler' },
];
