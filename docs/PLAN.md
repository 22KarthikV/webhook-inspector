# Plan

## Phase 0: skeleton

| Task                                          | Owner        | Status |
| --------------------------------------------- | ------------ | ------ |
| Skeleton, shared types, schema, subagents, CI | orchestrator | done   |

## Phase 1: receiving

| Task                                              | Owner        | Status      |
| ------------------------------------------------- | ------------ | ----------- |
| PostgreSQL in CI, test config, this plan          | orchestrator | done        |
| Database connection and `migrate` script          | backend      | in progress |
| Signature check                                   | backend      | in progress |
| Store, process, list and read events; mask emails | backend      | in progress |
| Webhook route and mock CRM                        | backend      | in progress |
| `send-sample` script                              | backend      | in progress |
| Event list and detail page with sample data       | frontend     | in progress |
| Signature and storage tests                       | tester       | in progress |
| Review of the phase                               | reviewer     | to do       |

## Phase 2: sending again

| Task                                                  | Owner    | Status |
| ----------------------------------------------------- | -------- | ------ |
| Resend route and locking                              | backend  | to do  |
| Password check and `DEMO_MODE`                        | backend  | to do  |
| Plain-word reasons                                    | backend  | to do  |
| `seed` script with 50 bookings                        | backend  | to do  |
| Pages use real data; attempts history; working button | frontend | to do  |
| Resend, password and browser tests                    | tester   | to do  |
| Review of the phase                                   | reviewer | to do  |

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
