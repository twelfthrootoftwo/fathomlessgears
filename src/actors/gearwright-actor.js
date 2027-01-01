import {
	testFieldsExist,
	compatibleGearwrightVersion
} from "../items/import-validator.js";
import {Utils} from "../utilities/utils.js";
import {constructGrid} from "../grid/grid-base.js";
import {
	ACTOR_TYPES,
	ATTRIBUTES,
	CUSTOM_BACKGROUND_PART,
	DEEPWORD_NAME_MAP,
	SECTION_REGION_INDICES,
	GRID_SPACE_STATE
} from "../constants.js";

/**
 * Build an actor based on a Gearwright save (including interactive grid)
 * @param {HLMActor} actor The actor to populate
 * @param {Object} data JSON import of Gearwright save
 * @param {bool} importName Whether to use the name in the save
 * @param {bool} refill Whether a fisher imported before has their resources refilled
 */
export async function populateActorFromGearwright(
	actor,
	data,
	importName,
	refill
) {
	if (
		!testFieldsExist(data, actor.type) ||
		!compatibleGearwrightVersion(data)
	) {
		ui.notifications.error("Invalid Gearwright save data");
		let otherType =
			actor.type == ACTOR_TYPES.fisher
				? ACTOR_TYPES.fish
				: ACTOR_TYPES.fisher;
		if (testFieldsExist(data, otherType)) {
			ui.notifications.warn(`Did you mean to create a ${otherType}?`);
		}
		return false;
	}
	console.log("Importing actor from gearwright");
	actor.isImporting = true;
	actor.sheet?.element?.classList.add("waiting");
	const spent = getSpentResources(actor, refill);
	await actor.itemsManager.removeItems();
	switch (actor.type) {
		case ACTOR_TYPES.fisher:
			await buildFisher(actor, data, importName);
			await applySpentResources(actor, spent);
			break;
		case ACTOR_TYPES.fish:
			await buildFish(actor, data, importName);
			break;
	}
	await actor.setFlag("fathomlessgears", "initialised", true);
	actor.sheet?.element?.classList.remove("waiting");
	actor.isImporting = false;
}

const IMPORTED_RESOURCES = ["repair", "core", "marbles"];

/**
 * How much of each resource a fisher has used, so that importing again keeps it used
 * @param {HLMActor} actor The actor about to be imported over
 * @param {bool} refill Whether to refill the resources instead
 * @returns {Object} Amount spent, by resource
 */
function getSpentResources(actor, refill) {
	const spent = {};
	if (actor.type != ACTOR_TYPES.fisher) return spent;
	const keep =
		!refill && actor.getFlag("fathomlessgears", "initialised") === true;
	IMPORTED_RESOURCES.forEach((key) => {
		const resource = actor.system.resources[key];
		spent[key] = keep ? resource.max - resource.value : 0;
	});
	return spent;
}

async function applySpentResources(actor, spent) {
	const update = {};
	for (const [key, amount] of Object.entries(spent)) {
		const max = actor.system.resources[key].max;
		update[`system.resources.${key}.value`] = Math.max(0, max - amount);
	}
	await actor.update(update);
}

async function buildFisher(actor, data, importName) {
	if (data.callsign && importName) {
		actor.update({
			name: data.callsign,
			"prototypeToken.name": data.callsign
		});
	}
	const gridObject = await constructGrid(actor);
	await constructFisherData(data, actor);
	await applyFrame(data, actor, gridObject);
	gridObject.applyUnlocksByCoords(data.unlocks);
	await applyBackground(data, actor);
	await applyLabels(data, actor);
	await applyAdditionalFisher(data, actor);
	await applyInternals(data, actor, gridObject);
	if (actor.getFlag("fathomlessgears", "interactiveGrid")) {
		mapGridState(actor.grid, gridObject);
	}
	await actor.assignInteractiveGrid(gridObject);
}

async function buildFish(actor, data, importName) {
	if (data.name && importName) {
		actor.update({name: data.name, "prototypeToken.name": data.name});
	}
	if (data.template)
		actor.update({
			"system.template": Utils.capitaliseWords(
				Utils.fromLowerHyphen(data.template)
			)
		});
	await applySize(data, actor);
	await applyTemplate(data, actor);
	const gridObject = await constructGrid(actor);
	await applyInternals(data, actor, gridObject);
	gridObject.setAllToIntact();
	await actor.assignInteractiveGrid(gridObject);
}

/**
 * Applies base system data to actor (callsign, el, background)
 * @param {Object} importData Gearwright save
 * @param {HLMActor} actor The actor to populate
 */
async function constructFisherData(importData, actor) {
	// const actorData = foundry.utils.deepClone(actor.system);
	let historyDiff = {};
	// actorData.fisher_history.callsign = importData.callsign;
	// actorData.fisher_history.el = parseInt(importData.level);
	// actorData.fisher_history.background = Utils.capitaliseWords(
	// 	importData.background
	// );
	historyDiff.callsign = importData.callsign;
	historyDiff.el = parseInt(importData.level);
	historyDiff.background = Utils.capitaliseWords(importData.background);
	await actor.update({"system.fisher_history": historyDiff});
}

/**
 * Applies frame to actor
 * @param {Object} importData Gearwright save
 * @param {HLMActor} actor The actor to populate
 * @param {Grid} gridObject The new grid which will be assigned to the actor later
 */
async function applyFrame(importData, actor, gridObject) {
	const frame = await Utils.findCompendiumItemFromName(
		"frame_pc",
		importData.frame
	);
	if (frame) {
		await actor.itemsManager.applyFrame(frame);
		const unlocks = [];
		unlocks.push(...frame.system.default_unlocks);
		gridObject.applyUnlocksById(unlocks);
	} else {
		ui.notifications.warn(
			`Could not find frame ${importData.frame}, skipping`
		);
	}
}

async function applySize(importData, actor) {
	let size = null;
	try {
		size = await Utils.findCompendiumItemFromName("size", importData.size);
	} catch (_e) {
		if (importData.size == "siltstalker leviathan") {
			size = await Utils.findCompendiumItemFromName(
				"size",
				"siltstalker"
			);
		}
	}

	if (size) {
		await actor.itemsManager.applySize(size);
	} else {
		ui.notifications.warn(
			`Could not find size ${importData.size}, skipping`
		);
	}
}

/**
 * Applies internals data to actor, including the actor's interactive grid
 * @param {Object} importData Gearwright save
 * @param {HLMActor} actor The actor to populate
 * @param {Grid} gridObject The new grid which will be assigned to the actor later
 */
async function applyInternals(importData, actor, gridObject) {
	const internalsData = importData.internals;
	const targetCompendium =
		actor.type == ACTOR_TYPES.fisher ? "internal_pc" : "internal_npc";

	for (const [key, internals] of Object.entries(internalsData)) {
		let targetRegion =
			gridObject.gridRegions[await getRegionIndexFromKey(key, actor)];

		for (const internalIdentifier of internals) {
			if (internalIdentifier.internal_name) {
				const internal = await Utils.findCompendiumItemFromName(
					targetCompendium,
					Utils.capitaliseWords(
						Utils.fromLowerHyphen(internalIdentifier.internal_name)
					)
				);
				if (internal) {
					const internalId =
						await actor.itemsManager.applyInternal(internal);
					const spaces = identifyInternalSpaces(
						internal,
						targetRegion,
						internalIdentifier.slot.x +
							internalIdentifier.slot.y * targetRegion.width
					);
					spaces.forEach((id) => {
						const space = gridObject.findGridSpace(id);
						space.setInternal(
							internalId,
							`${internal.system.type}Internal`
						);
					});
				} else {
					ui.notifications.warn(
						`Could not find internal ${internalIdentifier.internal_name}, skipping`
					);
				}
			}
		}
	}
}

async function applyTemplate(importData, actor) {
	const template = {attributes: {}};
	if (!importData.template) return;
	const templateName = Utils.capitaliseWords(
		Utils.fromLowerHyphen(importData.template)
	);

	importData.mutations.forEach((item) => {
		if (item == ATTRIBUTES.ballast) {
			template.attributes.ballast =
				(template.attributes.ballast || 0) - 1;
		} else if (item == ATTRIBUTES.sensors) {
			template.attributes[item] = template.attributes[item] + 3 || 3;
		} else {
			template.attributes[item] = template.attributes[item] + 1 || 1;
		}
	});

	await actor.itemsManager.applyTemplateSystem(template, templateName);
}

async function applyBackground(importData, actor) {
	const backgroundName = importData.background;
	if (!backgroundName) return;
	const backgroundBase = await Utils.findCompendiumItemFromName(
		"background",
		Utils.capitaliseWords(Utils.fromLowerHyphen(backgroundName))
	);

	if (!backgroundBase) {
		ui.notifications.warn(
			`Could not find background ${importData.background}, skipping`
		);
		return;
	}

	const background = foundry.utils.deepClone(backgroundBase.system);

	if (backgroundName == "custom") {
		importData.custom_background.forEach((item) => {
			switch (item) {
				case CUSTOM_BACKGROUND_PART.willpower:
					background.attributes.willpower =
						background.attributes.willpower + 1;
					break;
				case CUSTOM_BACKGROUND_PART.mental:
					background.attributes.mental =
						background.attributes.mental + 1;
					break;
				case CUSTOM_BACKGROUND_PART.marbles:
					background.marbles = background.marbles + 1;
					break;
				default:
					break;
			}
		});
	}
	await actor.itemsManager.applyBackgroundSystem(background);
}

async function applyLabels(importData, actor) {
	let newLabels = [];
	let newLabel = null;
	importData.labels.forEach((label) => {
		newLabel = {
			name: Utils.capitaliseWords(Utils.fromLowerHyphen(label)),
			description: ""
		};
		newLabels.push(newLabel);
	});
	Object.values(importData.custom_label_info).forEach((label) => {
		newLabel = {
			name: label.name,
			description: label.description
		};

		newLabels.push(newLabel);
	});

	await actor.update({"system.downtime.labels": newLabels});
}

async function applyAdditionalFisher(importData, actor) {
	const developments = importData.developments;
	let targetCompendium = "development";
	for (const developmentName of developments) {
		if (developmentName) {
			const development = await Utils.findCompendiumItemFromName(
				targetCompendium,
				Utils.capitaliseWords(Utils.fromLowerHyphen(developmentName))
			);
			if (development) {
				await actor.itemsManager.applyDevelopment(development);
			} else {
				ui.notifications.warn(
					`Could not find development ${developmentName}, skipping`
				);
			}
		}
	}

	const maneuvers = importData.maneuvers;
	if (importData.mental_maneuver) {
		maneuvers.push(importData.mental_maneuver);
	}
	targetCompendium = "maneuver";
	for (const maneuverName of maneuvers) {
		if (maneuverName) {
			const maneuver = await Utils.findCompendiumItemFromName(
				targetCompendium,
				Utils.capitaliseWords(Utils.fromLowerHyphen(maneuverName))
			);
			if (maneuver) {
				await actor.itemsManager.applyManeuver(maneuver);
			} else {
				ui.notifications.warn(
					`Could not find maneuver ${maneuverName}, skipping`
				);
			}
		}
	}

	const words = importData.deep_words;
	targetCompendium = "deep_word";
	for (const wordName of words) {
		if (wordName) {
			const wordId = DEEPWORD_NAME_MAP[wordName]
				? DEEPWORD_NAME_MAP[wordName]
				: wordName;
			const word = await Utils.findCompendiumItemFromName(
				targetCompendium,
				wordId
			);
			if (word) {
				await actor.itemsManager.applyDeepWord(word);
			} else {
				ui.notifications.warn(
					`Could not find deep word ${wordName}, skipping`
				);
			}
		}
	}
}

/**
 * Copies broken grid spaces from one grid to another
 * @param {Grid} source The grid to copy from
 * @param {Grid} destination The grid to copy to
 */
function mapGridState(source, destination) {
	source.gridRegions.forEach((region) => {
		if (region) {
			region.gridSpaces.forEach((row) => {
				row.forEach((space) => {
					const newSpace = destination.findGridSpace(space.id);
					if (
						space.state != GRID_SPACE_STATE.locked &&
						newSpace.state != GRID_SPACE_STATE.locked &&
						space.state != newSpace.state
					) {
						newSpace.setState(space.state);
					}
				});
			});
		}
	});
}

/**
 * Finds all grid spaces that a particular internal would occupy
 * @param {HLMInternal} internal The internal to map
 * @param {GridRegon} region The grid region to place the internal on
 * @param {int} originSpace The space that the internal's [0,0] grid point occupies
 * @returns a list of spaces the internal occupies
 */
function identifyInternalSpaces(internal, region, originSpace) {
	originSpace += region.gridSpaces[0][0].id;
	const internalSpaces = [];
	internal.system.grid_coords.forEach((relativeSpace) => {
		internalSpaces.push(
			parseInt(originSpace) +
				relativeSpace.x +
				relativeSpace.y * region.width
		);
	});
	return internalSpaces;
}

async function getRegionIndexFromKey(key, actor) {
	if (actor.type == ACTOR_TYPES.fisher) {
		return SECTION_REGION_INDICES.fisher[key];
	} else {
		let gridType = await actor.items.get(actor.system.gridType);
		switch (gridType.system.type) {
			case "leviathan":
				return SECTION_REGION_INDICES.leviathan[key];
			case "serpent_leviathan":
				return SECTION_REGION_INDICES.serpent[key];
			case "siltstalker":
				return SECTION_REGION_INDICES.siltstalker[key];
			default:
				return 0;
		}
	}
}
