// Fail closed: no invoice, customer or product is written to Netvisor from this project until the
// owner separately approves a test-company transfer with read-back. Credentials alone never enable it.
export function netvisorTransferAllowed(): boolean {
  return false;
}
