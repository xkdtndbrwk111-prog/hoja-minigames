# School settlement composition candidate

Extends durable dispatch with a normal-result fence, exact mapped identities and single-use settlement claims. The test actually invokes canonical TTCoins adapters on two isolated class ledger files after each durable claim. Lost charge/settlement/refund replies are read back without resending. The host result and non-start observations are synthetic trusted fixtures, not actual signed native host messages. Store is single-process fsync/rename fixture, not production CAS. No real data, host allocation, APK or production routes changed.
