import {NUMBERED_CONDITIONS} from "./conditions.js";

export class HLMActiveEffect extends ActiveEffect {
	_onCreate(data, options, userId) {
		super._onCreate(data, options, userId);
		this.transferToPairedActor(options, userId);
	}

	_onUpdate(changed, options, userId) {
		super._onUpdate(changed, options, userId);
		this.transferToPairedActor(options, userId);
	}

	_onDelete(options, userId) {
		super._onDelete(options, userId);
		this.transferToPairedActor(options, userId);
	}

	/**
	 * Keep an unlinked fish and its ballast token in step. The parent can be an item, or
	 * null on v14, where effects can be world or compendium documents.
	 */
	transferToPairedActor(options, userId) {
		const status = this.statuses.values().next().value;
		this.parent?.transferEffect?.(status, options, userId);
	}

	hasCounterFlag() {
		return this.flags.statuscounter;
	}

	getCounterValue() {
		let effectCounter = foundry.utils.getProperty(
			this,
			"flags.statuscounter.value"
		);
		return effectCounter;
	}

	async setCounterValue(value) {
		await this.setFlag("statuscounter", "value", value);
	}

	async setCounterVisibility() {
		const visible = NUMBERED_CONDITIONS.includes(
			this.statuses.values().next().value
		);
		await this.setFlag("statuscounter", "visible", visible);
	}
}
