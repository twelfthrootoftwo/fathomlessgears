const SETTING = "modifierFormat";
const CURRENT_FORMAT = 1;

export function registerModifierFormat() {
	game.settings.register("fathomlessgears", SETTING, {
		name: "Attribute modifier format",
		scope: "world",
		config: false,
		type: Number,
		default: 0
	});
}

/**
 * Attribute modifiers were saved as arrays before v13. The data model converts them as they
 * load, but not in the database, where a save with only the changed modifiers would replace
 * the whole array and lose the rest. Save the converted modifiers once, in full.
 */
export async function migrateModifierFormat() {
	if (game.users.activeGM?.id !== game.user.id) return;
	if (game.settings.get("fathomlessgears", SETTING) >= CURRENT_FORMAT) return;
	try {
		let complete = true;
		for (const actor of game.actors) {
			const attributes = actor.toObject().system.attributes;
			if (!(await save(actor, attributes))) complete = false;
		}
		for (const scene of game.scenes) {
			for (const token of scene.tokens) {
				if (token.actorLink || !token.actor || !token.baseActor)
					continue;
				const attributes = convertTokenAttributes(token);
				if (foundry.utils.isEmpty(attributes)) continue;
				if (!(await save(token.actor, attributes))) complete = false;
			}
		}
		if (complete) {
			await game.settings.set("fathomlessgears", SETTING, CURRENT_FORMAT);
		}
	} catch (error) {
		console.error("Could not convert attribute modifiers", error);
	}
}

/**
 * @returns {boolean} Whether the attributes were saved
 */
async function save(actor, attributes) {
	try {
		//Without diff: false, nothing looks changed and nothing is sent
		const saved = await actor.update(
			{"system.attributes": attributes},
			{diff: false, render: false}
		);
		if (saved) return true;
		console.error(`Modifiers of ${actor.name} were not converted`);
	} catch (error) {
		console.error(`Could not convert modifiers of ${actor.name}`, error);
	}
	return false;
}

/**
 * An unlinked token only saves the attributes that differ from its base actor. An array
 * replaced the base actor's list, but an object is merged with it, so a modifier that the
 * token had lost is added with a value of 0 to keep it from coming back.
 * @param {TokenDocument} token An unlinked token
 * @returns {object} The attributes that the token saves as arrays, converted
 */
function convertTokenAttributes(token) {
	const own = token.delta._source.system?.attributes ?? {};
	const current = token.actor.toObject().system.attributes;
	const base = token.baseActor.toObject().system.attributes;
	const converted = {};
	for (const [key, {values} = {}] of Object.entries(own)) {
		if (!current[key]) continue;
		const standard = current[key].values.standard;
		if (Array.isArray(values?.standard?.additions)) {
			standard.additions = cancelMissing(
				standard.additions,
				base[key]?.values.standard.additions
			);
			converted[key] = current[key];
		}
		if (Array.isArray(values?.bonus)) {
			current[key].values.bonus = cancelMissing(
				current[key].values.bonus,
				base[key]?.values.bonus
			);
			converted[key] = current[key];
		}
	}
	return converted;
}

function cancelMissing(modifiers, baseModifiers = {}) {
	const result = {...modifiers};
	for (const [source, modifier] of Object.entries(baseModifiers)) {
		result[source] ??= {...modifier, value: 0};
	}
	return result;
}
