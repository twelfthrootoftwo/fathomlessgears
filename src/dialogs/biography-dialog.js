import {HLMApplication} from "../sheets/application.js";

/**
 * Edits an actor's biography in its own window. The actor sheet re-renders whenever the
 * actor changes and submits all of its fields at once, so an editor inside it would lose
 * unsaved text, or save old values over changes made by others. This window saves only
 * the biography. Closing it saves too, and asks first if that would replace someone else's
 * newer text or if the text cannot be saved.
 */
export class BiographyDialog extends HLMApplication {
	static DEFAULT_OPTIONS = {
		classes: [
			"fathomlessgears",
			"biography-dialog",
			"themed",
			"theme-light"
		],
		window: {resizable: true},
		position: {width: 600, height: 500},
		actions: {
			//Not "save": the editor's own toolbar button has that action name
			saveAndClose: BiographyDialog.#onSaveAndClose
		}
	};

	static PARTS = {
		main: {
			template: "systems/fathomlessgears/templates/biography-dialog.html"
		}
	};

	actor;
	#editor;
	#saving = null;
	/** The editor's text when last opened or saved. Undefined before then, or once discarded */
	#savedText;
	/** The actor's biography that the text in the editor is based on */
	#baseBiography;

	constructor(actor, options = {}) {
		super({...options, id: BiographyDialog.#getId(actor)});
		this.actor = actor;
	}

	/**
	 * Open the editor for an actor, or bring it to the front if it is already open.
	 * @param {HLMActor} actor The actor whose biography to edit
	 */
	static open(actor) {
		const existing = foundry.applications.instances.get(
			BiographyDialog.#getId(actor)
		);
		if (existing) {
			existing.maximize();
			existing.bringToFront();
			return;
		}
		new BiographyDialog(actor).render({force: true});
	}

	static #getId(actor) {
		return `biography-${actor.uuid.replaceAll(".", "-")}`;
	}

	get title() {
		return game.i18n.format("BIOGRAPHY.title", {name: this.actor.name});
	}

	/**
	 * Rendering again would replace the editor and the text in it. This also blocks moving the
	 * window out of the page on v14, which goes through a render (see _canDetach).
	 * @inheritdoc
	 */
	_canRender(options) {
		if (this.rendered) return false;
		return super._canRender(options);
	}

	/**
	 * v14 only. Moving the window out of the page restarts the editor, and a question asked
	 * when it is closed there could leave its text out of reach. This only hides the control:
	 * _canRender blocks the move itself.
	 * @inheritdoc
	 */
	_canDetach() {
		return false;
	}

	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		context.biography = this.#baseBiography = this.actor.system.biography;
		return context;
	}

	/**
	 * The editor starts as soon as it is added to the page, so listen before that.
	 * @inheritdoc
	 */
	_attachPartListeners(partId, htmlElement, options) {
		super._attachPartListeners(partId, htmlElement, options);
		this.#editor = htmlElement.querySelector("prose-mirror");
		//The editor tidies the HTML it is given, so compare with its own version of it
		this.#editor.addEventListener(
			"open",
			() => (this.#savedText = this.#getText()),
			{once: true}
		);
		//Fired by the save button in the editor's toolbar, and when the editor is removed.
		//Not "change", which is skipped when trying again after a failed save.
		this.#editor.addEventListener("save", async () => {
			await this.#save();
			if (this.#savedText === undefined) super.close();
		});
	}

	/** @inheritdoc */
	async close(options) {
		if (!(await this.#save())) return this;
		return super.close(options);
	}

	#getText() {
		//v13 does not count text typed in the HTML source view until that view is left
		const source = this.#editor.querySelector(":scope > .source-editor");
		return source?.value ?? this.#editor.value;
	}

	/**
	 * Save the text if it was edited. Calls made while a save is running share its result.
	 * @returns {Promise<boolean>} Whether the window may close
	 */
	#save() {
		this.#saving ??= this.#saveText().finally(() => {
			this.#saving = null;
		});
		return this.#saving;
	}

	async #saveText() {
		//Nothing typed yet, or nothing to keep
		if (this.#savedText === undefined) return true;
		//Repeated in case more is typed while a save is running
		for (
			let text = this.#getText();
			text !== this.#savedText;
			text = this.#getText()
		) {
			const current = this.actor.system.biography;
			if (current !== this.#baseBiography && current !== text) {
				const choice = await this.#ask("conflict", ["mine", "theirs"]);
				if (choice === "theirs") return this.#discard();
				if (choice !== "mine") return false;
				text = this.#getText();
			}
			if (!(await this.#updateActor(text))) {
				const choice = await this.#ask("failed", ["discard"]);
				return choice === "discard" && this.#discard();
			}
			this.#savedText = text;
			this.#baseBiography = this.actor.system.biography;
		}
		return true;
	}

	#discard() {
		//Removing the editor from the page asks for one more save
		this.#savedText = undefined;
		return true;
	}

	/**
	 * @param {string} text The new biography
	 * @returns {Promise<boolean>} Whether the actor now has it
	 */
	async #updateActor(text) {
		//Updating a deleted actor does not always fail
		if (!fromUuidSync(this.actor.uuid)) return false;
		try {
			const updated = await this.actor.update({
				"system.biography": text
			});
			//Nothing is returned if a module stopped the update, or if nothing changed
			return Boolean(updated) || this.actor.system.biography === text;
		} catch (error) {
			console.error(error);
			return false;
		}
	}

	/**
	 * Ask what to do with text that cannot simply be saved.
	 * @param {string} reason Which question to ask
	 * @param {string[]} choices The buttons to offer, besides going back to the editor
	 * @returns {Promise<string>} The choice made, or "back"
	 */
	async #ask(reason, choices) {
		const choice = await foundry.applications.api.DialogV2.wait({
			classes: ["fathomlessgears", "themed", "theme-light"],
			window: {title: this.title},
			content: `<p>${game.i18n.localize(`BIOGRAPHY.${reason}`)}</p>`,
			modal: true,
			rejectClose: false,
			buttons: [...choices, "back"].map((action) => ({
				action,
				label: `BIOGRAPHY.${action}`,
				default: action === "back"
			}))
		});
		return choice ?? "back";
	}

	static async #onSaveAndClose() {
		await this.close();
	}
}
