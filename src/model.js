/**
 * Makes sure `model` is installed in Ollama, downloading it if allowed.
 */
export async function ensureModelInstalled({ client, model, autoPull, log, onPullProgress }) {
  if (await isModelInstalled(client, model)) {
    log(`Model "${model}" is installed`);
    return;
  }

  if (!autoPull) {
    throw new Error(
      `Model "${model}" is not installed. Run "ollama pull ${model}" or set "autoPull: true".`
    );
  }

  log(`Model "${model}" not found. Downloading (first time only)...`);
  await pullModel({ client, model, log, onPullProgress });
  log(`Model "${model}" is ready`);
}

async function isModelInstalled(client, model) {
  const { models } = await client.list();
  const installedNames = models.map((m) => m.name ?? m.model);
  return installedNames.includes(withDefaultTag(model));
}

/** "llama3" is stored by Ollama as "llama3:latest". */
function withDefaultTag(model) {
  const lastPart = model.split("/").pop();
  const hasTag = lastPart.includes(":");
  return hasTag ? model : `${model}:latest`;
}

async function pullModel({ client, model, log, onPullProgress }) {
  const logProgress = createPullProgressLogger(log);
  const updates = await client.pull({ model, stream: true });

  for await (const update of updates) {
    onPullProgress?.(update);
    logProgress(update);
  }
}

/** Logs each new download step, and then every 10% of progress. */
function createPullProgressLogger(log) {
  let lastStatus = "";
  let lastLoggedPercent = -1;

  return (update) => {
    if (update.status !== lastStatus) {
      lastStatus = update.status;
      lastLoggedPercent = -1;
      log(`pull: ${update.status}`);
    }

    const percent = percentDone(update);
    if (percent !== null && (percent >= lastLoggedPercent + 10 || percent === 100)) {
      lastLoggedPercent = percent;
      log(`pull: ${update.status} ${percent}%`);
    }
  };
}

function percentDone({ completed, total }) {
  if (!completed || !total) return null;
  return Math.floor((completed / total) * 100);
}
