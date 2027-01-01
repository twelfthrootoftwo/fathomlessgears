/**
 * Foundry v13/v14 compatibility helpers.
 *
 * Every call site that needs to branch on a v13-vs-v14 API difference should import from
 * here instead of feature-detecting inline, so there is exactly one place to update when a
 * shim is eventually removed by core.
 */

/**
 * Update data that deletes one key from an object when the document is saved.
 * v14 uses an operator as the value; v13 uses a prefix on the key.
 * @param {string} key The key to delete
 * @returns {object} An entry to merge into the update data
 */
export function deletionEntry(key) {
	const Deletion = foundry.data.operators?.ForcedDeletion;
	return Deletion ? {[key]: new Deletion()} : {[`-=${key}`]: null};
}
