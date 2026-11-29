package com.cnw.medical_system;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:medicaltest;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.jpa.database-platform=org.hibernate.dialect.H2Dialect",
        "spring.jpa.hibernate.ddl-auto=validate",
        "spring.sql.init.mode=always"
})
@AutoConfigureMockMvc
class MedicalSystemApplicationTests {

    @Autowired
    MockMvc mockMvc;

    @Autowired
    JdbcTemplate jdbc;

    @Test
    void contextLoads() {
    }

    @Test
    void lesionEpisodeAndLocationCrudEndpointsWork() throws Exception {
        String authorization = registerPatient("0912345687");
        MvcResult createdRecord = mockMvc.perform(post("/medical_records")
                        .header("Authorization", authorization)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"template_id\":\"1\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value("1000"))
                .andReturn();
        long recordId = readJson(createdRecord).path("data").path("medical_record_id").asLong();

        MvcResult createdEpisode = mockMvc.perform(post("/lesion-episodes")
                        .header("Authorization", authorization)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"medical_record_id":%d,"name":"Test episode"}
                                """.formatted(recordId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value("1000"))
                .andExpect(jsonPath("$.data.name").value("Test episode"))
                .andReturn();
        long episodeId = readJson(createdEpisode).path("data").path("episode_id").asLong();

        MvcResult createdLocation = mockMvc.perform(post("/lesion-locations")
                        .header("Authorization", authorization)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"episode_id":%d,"body_part":"arm"}
                                """.formatted(episodeId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value("1000"))
                .andReturn();
        long locationId = readJson(createdLocation).path("data").path("lesion_location_id").asLong();

        mockMvc.perform(get("/lesion-locations/episode/{id}", episodeId)
                        .header("Authorization", authorization))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].body_part").value("arm"));

        mockMvc.perform(patch("/lesion-episodes/{id}", episodeId)
                        .header("Authorization", authorization)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Updated episode\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.name").value("Updated episode"));

        mockMvc.perform(patch("/lesion-locations/{id}", locationId)
                        .header("Authorization", authorization)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"body_part\":\"leg\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.body_part").value("leg"));

        String otherPatient = registerPatient("0912345688");
        mockMvc.perform(get("/lesion-episodes/{id}", episodeId).header("Authorization", otherPatient))
                .andExpect(jsonPath("$.code").value("1009"));

        mockMvc.perform(delete("/lesion-locations/{id}", locationId).header("Authorization", authorization))
                .andExpect(jsonPath("$.code").value("1000"));
        mockMvc.perform(delete("/lesion-episodes/{id}", episodeId).header("Authorization", authorization))
                .andExpect(jsonPath("$.code").value("1000"));
        mockMvc.perform(get("/lesion-episodes/{id}", episodeId).header("Authorization", authorization))
                .andExpect(jsonPath("$.code").value("9992"));
    }

    @Test
    void profileRetainsCareerAndDisabledAccountsCannotUseExistingSessions() throws Exception {
        String phone = "0912345679";
        String authorization = registerPatient(phone);
        mockMvc.perform(put("/profile").header("Authorization", authorization)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"career\":\"Giáo viên\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.career").value("Giáo viên"));

        mockMvc.perform(get("/profile").header("Authorization", authorization))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.career").value("Giáo viên"));

        jdbc.update("""
                UPDATE taikhoan SET trang_thai_hoat_dong=false
                WHERE ma_nguoi=(SELECT ma_nguoi FROM nguoi WHERE so_dien_thoai=?)
                """, phone);
        mockMvc.perform(get("/profile").header("Authorization", authorization))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("1009"));
    }

    private String registerPatient(String phone) throws Exception {
        mockMvc.perform(post("/auth/signup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"full_name":"Lesion Test Patient","phone":"%s","password":"TestPassword123"}
                                """.formatted(phone)))
                .andExpect(status().isOk());
        MvcResult login = mockMvc.perform(post("/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"phone":"%s","password":"TestPassword123"}
                                """.formatted(phone)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.token").isNotEmpty())
                .andReturn();
        return "Bearer " + readJson(login).path("data").path("token").asText();
    }

    private com.fasterxml.jackson.databind.JsonNode readJson(MvcResult result) throws Exception {
        return new com.fasterxml.jackson.databind.ObjectMapper().readTree(result.getResponse().getContentAsString());
    }
}
