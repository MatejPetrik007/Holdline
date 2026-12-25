// SPDX-License-Identifier: GPL-3.0-only
// The protocol and the checks, without Android, so that the tests run on any computer.
plugins {
    alias(libs.plugins.kotlin.jvm)
}

kotlin {
    jvmToolchain(17)
}

dependencies {
    api(libs.coroutines.core)
    implementation(libs.serialization.json)
    implementation(libs.bouncycastle)
    testImplementation(libs.junit)
}

tasks.test {
    // The simulator of the unit (firmware/household/core/test/hl_unit_sim.cpp); see app/README.md.
    inputs.property("sim", providers.environmentVariable("HL_UNIT_SIM").orElse(""))
}
