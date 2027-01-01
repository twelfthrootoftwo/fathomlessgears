import {Utils} from "../utilities/utils.js";
import {AttackHandler} from "../actions/attack.js";
import {deletionEntry} from "../utilities/compat.js";
import {
	ACTOR_TYPES,
	ATTRIBUTES,
	HIT_TYPE,
	ATTRIBUTE_MIN,
	ATTRIBUTE_MAX_ROLLED,
	ATTRIBUTE_MAX_FLAT,
	BALLAST_MIN,
	BALLAST_MAX
} from "../constants.js";

import {Grid} from "../grid/grid-base.js";
import {ItemsManager} from "./items-manager.js";
import {
	// ATTRIBUTE_ONLY_CONDITIONS,
	findConditionFromStatus,
	findConditionEffect,
	NUMBERED_CONDITIONS,
	quickCreateCounter,
	CONDITIONS
} from "../conditions/conditions.js";

/**
 * Extend the base Actor document to support attributes and groups with a custom template creation dialog.
 * @extends {Actor}
 */
export class HLMActor extends Actor {
	/** @inheritdoc */
	prepareDerivedData() {
		super.prepareDerivedData();
		if (this.getFlag("fathomlessgears", "interactiveGrid")) {
			this.grid = new Grid(this.system.grid);
			this.grid.actor = this;
		}
		const items = this.itemTypes;

		const internals = items.internal_pc.concat(items.internal_npc);
		internals.forEach((internal) => {
			internal.description_text = internal.getInternalDescriptionText();
		});

		const attackItems = items.internal_pc
			.concat(items.internal_npc)
			.concat(items.maneuver)
			.concat(items.deep_word);
		attackItems.forEach((item) => {
			if (item.system.attack) {
				item.system.attack.damageDescription =
					item.getDamageDescription(this);
				item.system.attack.damageNumber = item.getDamageNumber(this);
			}
		});

		this.itemsManager = new ItemsManager(this);

		this.system.attributes.ballast = this.calculateBallast();
		this.applyConditions();
	}

	/** @inheritdoc */
	_onCreate(data, options, userId) {
		super._onCreate(data, options, userId);
		if (game.user._id == userId) {
			this.setFlag("fathomlessgears", "initialised", false);

			if (this.type == ACTOR_TYPES.fish) {
				//Initialise scanning state
				const flag = this.getFlag("fathomlessgears", "scanned");
				if (flag == null || flag == undefined) {
					this.setFlag("fathomlessgears", "scanned", false);
				}

				//Default fish to None permissions
				let ownership = foundry.utils.deepClone(this.ownership);
				ownership["default"] = 0;
				this.update({ownership});
			} else if (this.type == ACTOR_TYPES.fisher) {
				if (!this.system.gridType) {
					this.itemsManager = new ItemsManager(this);
					Utils.getGridFromSize("Fisher").then((grid) => {
						this.itemsManager.applyGrid(grid);
					});
				}

				//Default fishers to Observer permission
				let ownership = foundry.utils.deepClone(this.ownership);
				ownership["default"] = 2;
				this.update({ownership});

				//Set token to Linked
				this.update({"prototypeToken.actorLink": true});
			}
		}
	}

	/** @inheritdoc */
	async update(data, options) {
		for (const [key, value] of Object.entries(data)) {
			if (key == "system.attributes") {
				//All attributes
				data[key] = this._prepareAttributes(value);
			} else if (key.startsWith("system.attributes.")) {
				//One attribute
				data[key] = this._prepareAttribute(key.split(".")[2], value);
			} else if (key == "system" && value?.attributes) {
				//Generic system object. A live model casts to its stored source, which
				//drops changes made in place
				const system =
					value instanceof foundry.abstract.DataModel
						? value.toObject(false)
						: {...value};
				system.attributes = this._prepareAttributes(value.attributes);
				data[key] = system;
			}
		}
		const result = await super.update(data, options);
		//Not awaited, as it waits for condition counters to be saved
		this.applyConditions();
		return result;
	}

	/**
	 * Recalculate every attribute in an object of attributes, and prepare it for saving
	 * @param {object} attributes Attribute data keyed by attribute
	 */
	_prepareAttributes(attributes) {
		return Object.fromEntries(
			Object.entries(attributes).map(([key, attrData]) => [
				key,
				this._prepareAttribute(key, attrData)
			])
		);
	}

	/**
	 * Recalculate one attribute without its condition modifiers, and prepare it for saving.
	 * Partial data (such as a sheet submission) is returned unchanged.
	 * @param {ATTRIBUTE} key The attribute
	 * @param {object} attrData Data for the attribute
	 * @returns The data to save
	 */
	_prepareAttribute(key, attrData) {
		const standard = attrData?.values?.standard;
		if (!standard?.additions || typeof standard.base != "number") {
			return attrData;
		}
		for (const [source, modifier] of Object.entries(standard.additions)) {
			if (modifier.type == "condition") delete standard.additions[source];
		}
		const result = foundry.utils.deepClone(
			this.calculateAttributeData(attrData)
		);
		const saved = this._source.system.attributes[key]?.values;
		result.values.standard.additions = this._prepareModifiers(
			standard.additions,
			saved?.standard.additions
		);
		if (attrData.values.bonus) {
			result.values.bonus = this._prepareModifiers(
				attrData.values.bonus,
				saved?.bonus
			);
		}
		return result;
	}

	/**
	 * Foundry merges objects when saving, so a modifier that is only missing from the new
	 * list would stay in the saved data. Mark those to be removed.
	 * @param {object} modifiers The modifiers to save, keyed by source
	 * @param {object} saved The modifiers in the saved data, keyed by source
	 */
	_prepareModifiers(modifiers, saved = {}) {
		const result = {};
		for (const [source, modifier] of Object.entries(modifiers)) {
			result[source] = {...modifier};
		}
		for (const [source, modifier] of Object.entries(saved)) {
			if (source in modifiers) continue;
			if (this.isToken) {
				//An unlinked token cannot record the removal of something it inherits
				//from its base actor, so cancel it out instead
				result[source] = {...modifier, value: 0};
			} else {
				Object.assign(result, deletionEntry(source));
			}
		}
		return result;
	}

	/**
	 * Mirror a single effect change (create/update/delete) from this actor onto
	 * its paired ballast/original actor, and vice versa. Guarded so that only the
	 * client of the user whose action actually triggered the change performs the
	 * mirroring - "first owner" used to be used for this, but it names a fixed
	 * user unrelated to who is acting, which blocked other players from reliably
	 * applying conditions to either token in the pair. Whoever can't write to the
	 * paired actor simply has the mirrored update rejected by ownership checks,
	 * same as any other edit.
	 *
	 * Deliberately mirrors the *specific* change that was just made, rather than
	 * diffing this actor's and the paired actor's full effect lists and
	 * reconciling - that older design couldn't tell "the paired actor has this
	 * and I never did" (needs adding here) apart from "the paired actor still has
	 * this because I only just deleted my own copy" (needs deleting there too,
	 * not re-adding here). Both look identical as a plain diff, which made it
	 * impossible to ever delete a condition on an actor with a ballast pairing -
	 * the other side's still-present copy would always get re-added right back.
	 * @param {string} [userId] The id of the user whose action triggered this call, from the
	 * ActiveEffect's _onCreate/_onUpdate/_onDelete. Omit only for a manually-triggered call.
	 * @param {"create"|"update"|"delete"} [changeType] What just happened to `effect` on this actor.
	 * @param {ActiveEffect} [effect] The effect that was created/updated/deleted.
	 */
	async transferEffects(userId, changeType, effect) {
		if (userId && userId !== game.user.id) return;
		if (!changeType || !effect) return;
		if (this.transferringPromise) {
			//A pass is already running and may have started before whatever change
			//prompted this call (e.g. rapid repeated clicks on a status icon under a
			//slow connection, or several conditions being transferred at once when a
			//ballast token is created) - queue this one and wait for the in-flight
			//pass instead of returning early with an update that could still be
			//dropped. Queued changes are drained in FIFO order (see the `shift()`
			//below) so they're applied in the same order they actually happened.
			if (!this.queuedTransfers) this.queuedTransfers = [];
			this.queuedTransfers.push({changeType, effect});
			return this.transferringPromise;
		}
		this.transferringPromise = this._transferEffects(
			changeType,
			effect
		).finally(() => {
			this.transferringPromise = null;
		});
		return this.transferringPromise;
	}

	async _transferEffects(changeType, effect) {
		if (!effect.statuses.has("ballast")) {
			let thisIsBallast = Boolean(
				this.getFlag("fathomlessgears", "originalActorReference")
			);
			let pairedActorId = thisIsBallast
				? this.getFlag("fathomlessgears", "originalActorReference")
				: this.getFlag("fathomlessgears", "ballastActorReference");
			let pairedActor = pairedActorId
				? fromUuidSync(pairedActorId)
				: null;
			let pairedTokens = thisIsBallast
				? pairedActor?.getNonBallastTokens()
				: pairedActor?.getBallastTokens();
			if (pairedTokens && pairedTokens.length > 0) {
				const pairedActorInstance = pairedTokens[0].actor;
				const matchingEffect = pairedActorInstance.appliedEffects.find(
					(pairedEffect) => pairedEffect.name == effect.name
				);
				switch (changeType) {
					case "create":
						if (!matchingEffect) {
							const statusKey = effect.statuses
								.values()
								.next().value;
							await pairedActorInstance.toggleStatusEffect(
								statusKey
							);
							const createdEffect =
								pairedActorInstance.appliedEffects.find(
									(appliedEffect) =>
										appliedEffect.statuses.has(statusKey)
								);
							if (createdEffect) {
								await quickCreateCounter(
									createdEffect,
									effect.getCounterValue()
								);
							}
						}
						break;
					case "delete":
						if (matchingEffect) {
							const statusKey = matchingEffect.statuses
								.values()
								.next().value;
							await pairedActorInstance.toggleStatusEffect(
								statusKey,
								{active: false}
							);
						}
						break;
					case "update":
						if (
							effect.getCounterValue() !==
							matchingEffect.getCounterValue()
						) {
							await quickCreateCounter(
								matchingEffect,
								effect.getCounterValue()
							);
						}
						break;
				}
			}
		}
		if (this.queuedTransfers?.length > 0) {
			const next = this.queuedTransfers.shift();
			await this._transferEffects(next.changeType, next.effect);
		}
	}

	async getPairedTokenValue(targetEffect) {
		let thisIsBallast = Boolean(
			this.getFlag("fathomlessgears", "originalActorReference")
		);
		let pairedActorId = thisIsBallast
			? this.getFlag("fathomlessgears", "originalActorReference")
			: this.getFlag("fathomlessgears", "ballastActorReference");
		let pairedActor = fromUuidSync(pairedActorId);
		if (!pairedActor) return;
		let pairedEffects = pairedActor.appliedEffects;
		let matchingEffect = pairedEffects.find(
			(effect) => effect.name == targetEffect.name
		);
		if (!matchingEffect) return;
		return matchingEffect.getCounterValue();
	}

	/**
	 * Recompute attributesWithConditions from the current base attributes and active effects.
	 * Callers should await this (directly or via calculateAttributeTotals) whenever they need
	 * a guarantee that the displayed totals reflect the latest modifiers, since a bare fire-and-forget
	 * call may be coalesced with an already-running pass (see the queueApply handling below).
	 * @returns {Promise<void>} Resolves once attributesWithConditions reflects the state of
	 * system.attributes at the time this was called (or later).
	 */
	async applyConditions() {
		if (!game.availableConditionItems) {
			console.log("Conditions not ready yet");
			return;
		}
		if (!this.itemsManager) {
			this.itemsManager = new ItemsManager(this);
		}
		if (this.updatingConditionsPromise) {
			//A pass is already running. It may have started before whatever change
			//prompted this call, so queue another pass and wait for that one instead
			//of resolving early with data that could still be stale.
			this.queueApply = true;
			return this.updatingConditionsPromise;
		}
		this.updatingConditionsPromise = this._recalculateConditions().finally(
			() => {
				this.updatingConditionsPromise = null;
			}
		);
		return this.updatingConditionsPromise;
	}

	async _recalculateConditions() {
		if (
			foundry.utils.isNewerVersion(game.version, 12) &&
			!foundry.utils.isNewerVersion(game.version, 13)
		) {
			let attrs = this.toObject().system.attributes;
			this.attributesWithConditions = attrs;
		} else {
			this.attributesWithConditions = foundry.utils.deepClone(
				this.system.attributes
			);
		}
		try {
			const conditionNames = [];
			let effectArray = this.effects.contents;
			for (let activeEffect of effectArray) {
				let conditionName = activeEffect.statuses.values().next().value;
				conditionNames.push(conditionName);
				if (
					NUMBERED_CONDITIONS.includes(conditionName) &&
					!activeEffect.hasCounterFlag()
				) {
					//Wait for the value to be saved
					await new Promise((resolve) => setTimeout(resolve, 500));
					activeEffect = fromUuidSync(activeEffect.uuid);
					//Removed while waiting
					if (!activeEffect) continue;
				}
				if (
					Array.from(game.availableConditionItems?.keys()).includes(
						conditionName
					)
				) {
					await this.applySingleActiveEffect(activeEffect);
				}
			}
			setTimeout(() => {
				for (let app of Object.values(this.apps)) {
					if (
						!app.closing &&
						(app._state === 1 || app._state === 2)
					) {
						//rendering or rendered
						app.render();
					}
				}
			}, 100);
			if (this.queueApply) {
				this.queueApply = false;
				await this._recalculateConditions();
			}
		} catch (error) {
			console.error(error);
		}
	}

	async applySingleActiveEffect(activeEffect) {
		//A condition added without a counter counts as 1
		const counterValue =
			activeEffect.getCounterValue() ??
			(await this.getPairedTokenValue(activeEffect)) ??
			1;

		const effectValue = Math.max(Math.min(counterValue, 3), -3);

		const statusName = activeEffect.statuses.values().next().value;
		const templateCondition = await findConditionFromStatus(statusName);
		templateCondition.system.value = effectValue;
		await this.itemsManager.updateCondition(templateCondition);
	}

	/**
	 * Get the numerical value of a condition
	 * @param {str} conditionName Name of the condition
	 * @returns number
	 */
	getConditionValue(conditionName) {
		const condition = this.effects.getName(
			game.i18n.localize(`CONDITIONS.${conditionName}`)
		);
		if (!condition) return 0;
		return condition.getCounterValue() || 0;
	}

	getConditionItem(conditionName) {
		let targetCondition = null;
		this.itemTypes.condition.forEach((existingCondition) => {
			if (conditionName == existingCondition.name) {
				targetCondition = existingCondition;
			}
		});
		return targetCondition;
	}

	async locationHitMessage() {
		const locationResult = await AttackHandler.rollHitLocation(this);
		if (locationResult) {
			const displayString =
				await AttackHandler.generateLocationDisplay(locationResult);
			game.tagHandler.createChatMessage(displayString, this);
		}
	}

	/**
	 * Evaluate totals for all attributes & save results
	 */
	async calculateAttributeTotals(updateSource = true) {
		const updateData = {};
		Object.keys(this.system.attributes).forEach((key) => {
			updateData[key] = this.calculateSingleAttribute(key);
		});
		if (this._id && updateSource) {
			//Saved before anything is awaited: the save deletes modifiers missing from
			//this data, which would include any added in the meantime
			await this.update({"system.attributes": updateData});
			await this.updatingConditionsPromise;
		} else {
			await this.applyConditions();
		}
	}

	/**
	 * Calculate the total value of a chosen attribute
	 * @param {ATTRIBUTE} key Attribute to calculate
	 * @returns none
	 */
	calculateSingleAttribute(key) {
		if (key == "ballast") {
			let result = this.calculateBallast();
			return result;
		}
		return this.calculateAttributeData(this.system.attributes[key]);
	}

	calculateAttributeData(attr) {
		if (attr.key == "ballast") {
			let result = this.calculateBallastData(attr);
			return result;
		}

		let total = 0;
		total = attr.values.standard.base;
		Object.values(attr.values.standard.additions).forEach((val) => {
			total += val.value;
		});
		if (total < ATTRIBUTE_MIN) total = ATTRIBUTE_MIN;
		const applyAttributeMaxRolled = [
			ATTRIBUTES.close,
			ATTRIBUTES.far,
			ATTRIBUTES.power,
			ATTRIBUTES.speed
		];
		if (
			applyAttributeMaxRolled.includes(attr.key) &&
			total > ATTRIBUTE_MAX_ROLLED
		)
			total = ATTRIBUTE_MAX_ROLLED;
		if (Utils.isDefenceAttribute(attr.key) && total > ATTRIBUTE_MAX_FLAT)
			total = ATTRIBUTE_MAX_FLAT;
		if (attr.values.bonus) {
			Object.values(attr.values.bonus).forEach((val) => {
				total += val.value;
			});
		}

		attr.total = total;
		// this.applyConditions();
		return attr;
	}

	/**
	 * Change the base attribute value
	 * @param {string} attributeKey The attribute to change
	 * @param {int} value The new value
	 * @returns true if the change was successful, false if the attribute key is not valid
	 */
	setBaseAttributeValue(attributeKey, value) {
		if (!Utils.isAttribute(attributeKey)) return false;
		const targetAttribute = this.system.attributes[attributeKey];
		targetAttribute.values.standard.base = value;
		this.calculateSingleAttribute(attributeKey);
		return true;
	}

	/**
	 * Apply a (standard) modifier to an attribute
	 * @param {ATTRIBUTE} key The attribute to add the modifier to
	 * @param {AttributeElement} modifier The modifier to add
	 */
	addAttributeModifier(key, modifier) {
		const targetAttribute = this.system.attributes[key];
		targetAttribute.values.standard.additions[modifier.source] = modifier;
		this.calculateSingleAttribute(key);
	}

	/**
	 * Removes an attribute modifier from memory only, without persisting the change.
	 * Use this when removing several modifiers as part of one logical operation (e.g.
	 * breaking an internal that affects multiple attributes) so the caller can persist
	 * everything with a single trailing update (e.g. calculateAttributeTotals) instead
	 * of one round trip per modifier.
	 * @param {ATTRIBUTE} key The attribute to modify
	 * @param {string} source The id of the modifier to remove (usually the id of the object that created it)
	 * @returns true if a modifier was found and removed, false otherwise
	 */
	removeAttributeModifierLocal(key, source) {
		const targetAttribute = this.system.attributes[key];
		if (!targetAttribute.values.standard.additions[source]) {
			console.log(`Could not find modifier ${source}`);
			return false;
		}
		delete targetAttribute.values.standard.additions[source];
		this.system.attributes[key] = this.calculateSingleAttribute(key);
		return true;
	}

	/**
	 * Removes an attribute modifier, if it exists, and immediately persists the change.
	 * @param {ATTRIBUTE} key The attribute to modify
	 * @param {string} source The id of the modifier to remove (usually the id of the object that created it)
	 */
	async removeAttributeModifier(key, source) {
		if (!this.removeAttributeModifierLocal(key, source)) return false;
		await this.update({
			[`system.attributes.${key}`]: this.system.attributes[key]
		});
		return true;
	}

	/**
	 * Change the current & maximum values of a resource
	 * @param {string} resourceKey The resource to modify
	 * @param {int} value The value change to apply
	 * @returns True if the change was successful, False if the key is not a resource
	 */
	modifyResourceValue(resourceKey, value) {
		if (!Utils.isResource(resourceKey)) return false;
		this.system.resources[resourceKey].value += value;
		this.system.resources[resourceKey].max += value;
		if (this.system.resources[resourceKey].value < 0)
			this.system.resources[resourceKey].value = 0;
		if (this.system.resources[resourceKey].max < 0)
			this.system.resources[resourceKey].max = 0;
		return true;
	}

	/**
	 * Compute the actor's ballast value
	 */
	calculateBallast() {
		const ballast = this.calculateBallastData(
			this.system.attributes.ballast
		);
		this.system.attributes.ballast = ballast;
		// if (this.isOwner) {
		// 	this.update({
		// 		"system.attributes.ballast": this.system.attributes.ballast
		// 	}).then(() => {
		// 		this.applyConditions();
		// 	});
		// }

		return ballast;
	}

	async calculateBallastAsync() {
		const ballast = this.calculateBallastData(
			this.system.attributes.ballast
		);
		this.system.attributes.ballast = ballast;
		// await this.update({
		// 	"system.attributes.ballast": this.system.attributes.ballast
		// });
		await this.applyConditions();
	}

	calculateBallastData(ballast) {
		const weight = this.system.attributes.weight;

		//Calculate ballast weight from standard values only
		//Homebrew ballast modifications can be done via the ballast custom mods
		let weightTotal = weight.values.standard.base;
		Object.values(weight.values.standard.additions).forEach((element) => {
			weightTotal += element.value;
		});
		const weightBallast = Math.floor(weightTotal / 5);

		ballast.values.standard.weight = weightBallast;
		let ballastMods = 0;
		Object.values(ballast.values.standard.additions).forEach((element) => {
			ballastMods += element.value;
		});
		ballast.total = ballast.values.standard.base + weightBallast;

		if (ballast.total < BALLAST_MIN) ballast.total = BALLAST_MIN;
		if (ballast.total > BALLAST_MAX) ballast.total = BALLAST_MAX;

		ballast.total = ballast.total + ballastMods + ballast.values.custom;
		return ballast;
	}

	/**
	 * Send this actor's flat attributes to the chat log
	 */
	async shareFrameAbility() {
		const frame = this.itemTypes.frame_pc[0];
		frame.postToChat(this);
	}

	/**
	 * Posts the chat message associated with an internal
	 * @param {string} uuid The ID of the internal
	 */
	async postItem(uuid) {
		const item = this.items.get(uuid);
		item.postToChat(this);
	}

	/**
	 * Make an attack with an internal, and post the attack result to the chat
	 * @param {string} uuid The ID of the internal
	 * @param {ATTRIBUTE} attackKey The attacking attribute
	 * @param {int} totalDieCount Number of dice to roll
	 * @param {int} totalFlat Total flat bonus to the roll
	 * @param {COVER_STATE} cover Whether or not this attack is affected by cover
	 */
	async triggerRolledItem(rollParams) {
		const internal = this.items.get(rollParams.internalId);
		const rollOutput = await game.rollHandler.rollTargeted(rollParams);
		let displayString = await renderTemplate(
			"systems/fathomlessgears/templates/messages/internal.html",
			{
				internal: internal,
				minor_text: internal.getItemDescriptionText(),
				major_text_formatted: rollOutput.text,
				showDamage: rollOutput.result != HIT_TYPE.miss,
				damageText: game.i18n.localize("INTERNALS.damage"),
				marbleText: game.i18n.localize("INTERNALS.marbles")
			}
		);

		let tags = internal.getRollableTags();
		let tagsCopy = [];
		if (tags.length > 0) {
			tags.forEach((tag) => {
				let newTag = tag.toObject();
				if (tag.system.roll.success === null) {
					const matchingTag = internal.system.tags.find(
						(internalTag) =>
							Utils.toLowerHyphen(internalTag.name) ==
							Utils.toLowerHyphen(tag.name)
					);
					newTag.system.roll.success = matchingTag.value;
				}
				newTag.system.roll.name = newTag.name;
				newTag.rollspecs = JSON.stringify(newTag.system.roll);
				tagsCopy.push(newTag);
			});
			let tagButtonHtml = await renderTemplate(
				"systems/fathomlessgears/templates/partials/tag-buttons.html",
				{
					tags: tagsCopy
				}
			);
			displayString = displayString.concat(tagButtonHtml);
		}
		game.tagHandler.createChatMessage(displayString, this);
	}

	/**
	 * Switch this actor from interactive to image grid
	 */
	async removeInteractiveGrid() {
		let targetGridString =
			"systems/fathomlessgears/assets/blank-grid-fish.jpg";
		if (this.type == ACTOR_TYPES.fisher) {
			targetGridString = "systems/fathomlessgears/assets/blank-grid.jpg";
		}
		//One update: without the flag, the sheet uses system.grid as an image path
		await this.update({
			"system.grid": targetGridString,
			"flags.fathomlessgears.interactiveGrid": false
		});
		this.grid = null;
	}

	/**
	 * Remove this actor's interactive grid, then add a new internal
	 * @param {bool} proceed Take the action or no?
	 * @param {Object} args {internal: HLMInternal, actor: HLMActor}
	 */
	async applyInternalDeactivateGrid(proceed, args) {
		if (proceed) {
			await args.actor.itemsManager.queueChange(async () => {
				await args.actor.removeInteractiveGrid();
				await args.actor.itemsManager.applyInternal(args.internal);
			});
		}
	}

	/**
	 * Remove this actor's interactive grid, then remove an internal
	 * @param {bool} proceed Take the action or no?
	 * @param {Object} args {uuid: str, actor: HLMActor}
	 */
	async removeInternalDeactivateGrid(proceed, args) {
		if (proceed) {
			await args.actor.itemsManager.queueChange(async () => {
				await args.actor.removeInteractiveGrid();
				await args.actor.itemsManager._removeItem(args.uuid);
			});
		}
	}

	/**
	 * Assigns an initialised grid to this actor
	 * @param {Grid} gridObject The initialised grid for this actor
	 */
	async assignInteractiveGrid(gridObject) {
		this.grid = gridObject;
		//One update: without the flag, the sheet uses system.grid as an image path
		await this.update({
			"system.grid": gridObject.toJson(),
			"flags.fathomlessgears.interactiveGrid": true
		});
	}

	/**
	 * Get a list of users that have Observer or Owner permissions on this actor
	 * @returns a list of users
	 */
	async getObservers() {
		const observers = await game.users.filter((user) => {
			const isOwner = this.testUserPermission(
				user,
				CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER
			);
			const isObserver = this.testUserPermission(
				user,
				CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER
			);
			return isOwner || isObserver;
		});
		return observers;
	}

	async breakInternalMessage(internal) {
		const isBroken = await internal.isBroken();
		ChatMessage.create({
			whisper: await this.getObservers(),
			content: `${this.name}'s ${internal.name} ${
				isBroken ? "breaks!" : "is repaired"
			}`
		});
	}

	/**
	 * Toggle the scan state for this actor
	 * Written by VoidPhoenix, used with permission (thanks!)
	 */
	async toggleScan() {
		if (this.type != ACTOR_TYPES.fish) {
			return false;
		}
		const scanned = !(await this.getFlag("fathomlessgears", "scanned"));
		this.setFlag("fathomlessgears", "scanned", scanned);
		let ownership = foundry.utils.deepClone(this.ownership);
		ownership["default"] = scanned ? 2 : 0;
		await this.update({ownership});

		// Print the result to chat.
		let message = `<div style="display: flex; flex-direction: column; align-items: center;">
			<img src="${this.img}" style="border:none; max-height: 150px;"/>
			<div style="font-size: 16px;">Scan data available!</div>
		</div>`;
		if (!scanned) {
			message = `<div style="display: flex; flex-direction: column; align-items: center;">
				<div style="font-size: 16px; font-style: italic;">Scan revoked</div>
			</div>`;
		}

		// Send to chat

		game.tagHandler.createChatMessage(message, this);
	}

	/**
	 * Get a string reflecting whether this actor is scanned or not
	 * @returns str
	 */
	async getScanText() {
		if (await this.getFlag("fathomlessgears", "scanned")) {
			return game.i18n.localize("SHEET.scantrue");
		} else {
			return game.i18n.localize("SHEET.scanfalse");
		}
	}

	/**
	 * Declare a scan action
	 * @returns False if this action is invalid (this actor is a fish or there are no targeted actors)
	 */
	async scanTarget() {
		if (this.type == ACTOR_TYPES.fish) return false;
		const targetSet = game.user.targets;
		if (targetSet.size < 1) {
			//TODO allow choosing target afterwards
			ui.notifications.info(game.i18n.localize("MESSAGE.scannotarget"));
			return false;
		} else {
			const target = targetSet.values().next().value;
			const content = `<p class="message-text-only">${game.i18n
				.localize("MESSAGE.scantarget")
				.replace("_ACTOR_NAME_", this.name)
				.replace("_TARGET_NAME_", target.name)}</p>`;
			game.tagHandler.createChatMessage(content, this);
		}
	}

	updateDefaultTokenSize(size) {
		this.update({
			"prototypeToken.height": size,
			"prototypeToken.width": size
		});
	}

	getBallastTokens() {
		let result = this.getActiveTokens(true, true).filter(
			(t) => t.flags.fathomlessgears?.ballastToken
		);
		if (result.length == 0) {
			let pairedActor = fromUuidSync(
				this.getFlag("fathomlessgears", "ballastActorReference")
			);
			result = pairedActor?.getBallastTokens();
			// const allTokens = this.getActiveTokens(true, true);
			// result = allTokens.map(
			// 	(baseToken) =>
			// 		canvas.tokens.get(
			// 			baseToken.flags.fathomlessgears?.ballastTokenReference
			// 		).document
			// );
		}
		return result;
	}

	getNonBallastTokens() {
		let result = this.getActiveTokens(true, true).filter((t) => {
			return !(t.flags.fathomlessgears?.ballastToken == true);
		});
		if (result.length == 0) {
			let pairedActor = fromUuidSync(
				this.getFlag("fathomlessgears", "originalActorReference")
			);
			result = pairedActor?.getNonBallastTokens();
			// const allTokens = this.getActiveTokens(true, true);
			// result = allTokens.map(
			// 	(baseToken) =>
			// 		canvas.tokens.get(
			// 			baseToken.flags.fathomlessgears?.originalTokenReference
			// 		).document
			// );
		}
		return result;
	}

	removeFocused() {
		let tokens = this.getNonBallastTokens();
		if (tokens && tokens.length > 0) {
			let token = tokens[0];
			const currentFocus = this.effects.find((effect) =>
				effect.statuses.has(CONDITIONS.focused)
			);
			if (currentFocus) {
				let effectId = findConditionEffect(CONDITIONS.focused);
				token.toggleActiveEffect(effectId);
			}
		}
	}

	getRepairRequirements() {
		if (this.type == ACTOR_TYPES.fish) return null;
		const spaces = this.grid.calculateDamaged();
		const repair =
			this.system.resources.repair.max -
			this.system.resources.repair.value;
		return {
			damagedSpaces: spaces,
			missingRepairKits: repair
		};
	}
}
