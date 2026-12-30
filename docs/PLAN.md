# Plan

## Phase 0: skeleton

| Task                                          | Owner        | Status |
| --------------------------------------------- | ------------ | ------ |
| Skeleton, shared types, schema, subagents, CI | orchestrator | done   |

## Phase 1: receiving

| Task                                              | Owner        | Status |
| ------------------------------------------------- | ------------ | ------ |
| PostgreSQL in CI, test config, this plan          | orchestrator | done   |
| Database connection and `migrate` script          | backend      | done   |
| Signature check                                   | backend      | done   |
| Store, process, list and read events; mask emails | backend      | done   |
| Webhook route and mock CRM                        | backend      | done   |
| `send-sample` script                              | backend      | done   |
| Event list and detail page with sample data       | frontend     | done   |
| Signature and storage tests                       | tester       | done   |
| Review of the phase                               | reviewer     | to do  |

## Phase 2: sending again

| Task                                                                                           | Owner    | Status      |
| ---------------------------------------------------------------------------------------------- | -------- | ----------- |
| Resend route and locking                                                                       | backend  | in progress |
| Password check and `DEMO_MODE`                                                                 | backend  | in progress |
| Plain-word reasons                                                                             | backend  | done        |
| `seed` script with 50 bookings                                                                 | backend  | in progress |
| Pages use real data on every visit (not fixed at build time); attempts history; working button | frontend | in progress |
| Resend, password and browser tests                                                             | tester   | in progress |
| Review of the phase                                                                            | reviewer | to do       |

## Phase 3: proof

| Task                                                     | Owner        | Status |
| -------------------------------------------------------- | ------------ | ------ |
| Run the four checks and record them in `docs/RESULTS.md` | orchestrator | to do  |
| Prepare 10 failures, a raw log file and a results table  | backend      | to do  |
| 10 timed trials                                          | Karthik      | to do  |
| OWASP Top 10 check in `docs/SECURITY.md`                 | orchestrator | to do  |
| Review of the phase                                      | reviewer     | to do  |

## Phase 4: finish

| Task                                          | Owner        | Status |
| --------------------------------------------- | ------------ | ------ |
| README, `docs/DEPLOY.md`, `docs/INTERVIEW.md` | orchestrator | to do  |
| Final review                                  | reviewer     | to do  |
| Fill in what I decided and checked myself     | Karthik      | to do  |
