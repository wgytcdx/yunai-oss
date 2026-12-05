(async () => {
  const createBranchEndpoint = "/api/replace-with-your-create-branch-endpoint";
  const plans = [
    {
      repository: "team/repository-a",
      sourceBranch: "main",
      branches: ["feature/example-a", "feature/example-b"]
    },
    {
      repository: "team/repository-b",
      sourceBranch: "develop",
      branches: ["release/example"]
    }
  ];

  if (createBranchEndpoint.includes("replace-with-your")) {
    return {
      ok: false,
      message: "请先在 skills/batch-create-branches/browser.js 中填写内网 Git 创建分支接口。"
    };
  }

  async function createBranch(plan, branch) {
    // 按你的内网 Git 平台修改请求头和请求体字段。
    // 使用同源相对路径可复用当前页面登录态，无需在 Skill 中保存鉴权信息。
    return fetch(createBranchEndpoint, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        repository: plan.repository,
        branch,
        sourceBranch: plan.sourceBranch
      })
    });
  }

  const results = [];
  for (const plan of plans) {
    for (const branch of plan.branches) {
      try {
        const response = await createBranch(plan, branch);
        results.push({ repository: plan.repository, branch, ok: response.ok, status: response.status });
      } catch (error) {
        results.push({
          repository: plan.repository,
          branch,
          ok: false,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    }
  }

  const succeeded = results.filter((item) => item.ok).length;
  return {
    ok: succeeded === results.length,
    message: `批量创建完成：成功 ${succeeded}/${results.length}。`,
    results
  };
})();
