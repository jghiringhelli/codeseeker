// Ground truth shared by the synthetic benchmark and the real-embedding eval.

export interface GroundTruth {
  id: string;
  query: string;
  relevant: string[];  // relative filenames (basename is enough)
  description: string;
  /** For graph tests: files that should appear in graph-expanded results
   *  (not necessarily in FTS/vector top-N) */
  graphExpected?: string[];
}


export const GROUND_TRUTH: GroundTruth[] = [
  {
    id: 'auth-bcrypt',
    query: 'bcrypt authenticate password hash',
    relevant: ['UserService.js', 'user-service.js'],
    description: 'Both service files use bcrypt + authenticate/login',
  },
  {
    id: 'contract-validate',
    query: 'validateContract title parties email',
    relevant: ['contract-validator.js'],
    description: 'Only contract-validator has validateContract + parties + email',
  },
  {
    id: 'user-crud',
    query: 'getUserById getAllUsers updateUser deleteUser',
    relevant: ['UserController.js'],
    description: 'UserController defines all these method names',
    graphExpected: ['MegaController.js'],  // extends edge → should surface via graph
  },
  {
    id: 'jwt-token',
    query: 'jwt sign token userId expiresIn',
    relevant: ['UserService.js'],
    description: 'Only UserService uses jwt.sign with expiresIn',
    graphExpected: ['MegaController.js'],  // imports UserService → graph connects it
  },
  {
    id: 'factory-processor',
    query: 'createProcessor NDA employment factory switch',
    relevant: ['ProcessorFactory.js'],
    description: 'Only ProcessorFactory has these terms',
  },
  {
    id: 'interface-segregation',
    query: 'authenticateUser resetUserPassword createContract listContracts interface',
    relevant: ['IServiceProvider.js'],
    description: 'Only IServiceProvider has this method cluster',
  },
];

export const MULTILANG_GT: GroundTruth[] = [
  // ── TypeScript ─────────────────────────────────────────────────────────────
  {
    id: 'ts-jwt',
    query: 'Bearer jwt verify sign TokenExpiredError JwtMiddleware requireRole',
    relevant: ['jwt-middleware.ts'],
    description: 'TS: Express JWT middleware (exact class name + method names)',
    graphExpected: ['user-repository.ts'],  // imports edge from jwt-middleware → user-repo
  },
  {
    id: 'ts-repository',
    query: 'TypeORM DataSource IRepository GenericRepository findByEmail getRepository',
    relevant: ['user-repository.ts'],
    description: 'TS: TypeORM generic repository (exact class + interface names)',
  },
  {
    id: 'ts-eventbus',
    query: 'EventBus subscribe publish once wildcardListeners unsubscribe listenerCount',
    relevant: ['event-bus.ts'],
    description: 'TS: Typed EventBus (exact class name + method names)',
  },

  // ── Python ─────────────────────────────────────────────────────────────────
  {
    id: 'py-decorator',
    query: 'functools wraps login_required require_role Bearer jwt decode Flask',
    relevant: ['auth_decorator.py'],
    description: 'Python: @login_required decorator (exact function names)',
  },
  {
    id: 'py-async-repo',
    query: 'AsyncSession scalar_one_or_none save_many update_by_id AsyncRepository',
    relevant: ['async_repository.py'],
    description: 'Python: SQLAlchemy async repo (exact class + method names)',
    graphExpected: ['user_schema.py'],  // imports edge: async_repo → schema
  },
  {
    id: 'py-schema',
    query: 'Pydantic BaseModel EmailStr field_validator model_validator ConfigDict ALLOWED_ROLES',
    relevant: ['user_schema.py'],
    description: 'Python: Pydantic v2 schema (exact class names + decorators)',
  },

  // ── Go ─────────────────────────────────────────────────────────────────────
  {
    id: 'go-handler',
    query: 'UserService interface context.Context PathValue writeJSON ValidationError NewUserHandler',
    relevant: ['http_handler.go'],
    description: 'Go: HTTP handler with interface DI (exact type + func names)',
    graphExpected: ['worker_pool.go'],  // imports edge: handler → pool
  },
  {
    id: 'go-pool',
    query: 'WorkerPool goroutine WaitGroup channel TrySubmit numWorkers Submit',
    relevant: ['worker_pool.go'],
    description: 'Go: Generic worker pool (exact struct + method names)',
  },

  // ── Cross-language: same concept, two implementations ──────────────────────
  {
    id: 'cross-jwt-auth',
    query: 'JWT bearer token authenticate sign verify',
    relevant: ['jwt-middleware.ts', 'auth_decorator.py'],
    description: 'JWT auth concept spans TS middleware and Python decorator',
  },
  {
    id: 'cross-repository',
    query: 'generic repository find all save delete record',
    relevant: ['user-repository.ts', 'async_repository.py'],
    description: 'Repository pattern spans TS TypeORM and Python SQLAlchemy',
  },
];
